import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { CurrentSession, RequirePermission, Roles, EverydayStepUp } from '../common/decorators/auth.decorators';
import { AppError } from '../common/errors/app-error';
import type { AppRequest } from '../common/http/request-context';
import { metaOf } from '../identity/http';
import { IdentityModule } from '../identity/identity.module';
import { SessionService } from '../identity/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageModule } from '../storage/storage.module';
import { liveEntitlement, PAID_KEY } from '../entitlements/entitlement.service';
import { StorageService } from '../storage/storage.service';

/*
 * Admin-managed students and trainers (owner, 20 Nov 2026).
 * - Edit details of a student or trainer.
 * - "Delete" = ARCHIVE: needs a reason from the list; the description and the supporting document are optional. Sign-in stops at once, sessions end, the
 *   person leaves active lists; history (attendance, grades, certificates, payments, batches taught) stays.
 * - RESTORE brings an archived person back as they were (reason required).
 * - ERASE permanently removes personal data (name, email, phone, profile) and cannot be undone (a reason from the
 *   list and the typed word ERASE required). Records needed for accounts and audit stay, de-identified.
 * Every action is kept in person_removals (with the document) and in the hash-chained audit log.
 */

type Session = NonNullable<AppRequest['session']>;
type Upload = { originalname: string; mimetype: string; size: number; buffer: Buffer };
const DOC_TYPES = /^(application\/pdf|image\/(png|jpe?g|webp)|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
const MAX_DOC = 10 * 1024 * 1024;
const REASONS = ['resigned', 'contract_ended', 'terminated', 'transferred', 'withdrew', 'course_completed', 'fees_unpaid', 'misconduct', 'duplicate', 'data_erasure_request', 'other'];

class EditPersonDto {
  @IsOptional() @IsString() @Length(2, 100) name?: string;
  // Students only: the address they sign in with (owner, 1 Jan 2027).
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  // null clears the value
  @IsOptional() @Matches(/^[0-9+ -]{8,16}$/) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(80) city?: string | null;
  @IsOptional() @IsUUID() institutionId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) designation?: string;
  @IsOptional() @IsString() @MaxLength(120) speciality?: string;
}
class RemoveDto {
  @IsIn(REASONS) reasonCode!: string;
  // The description is optional, like the document (owner, 1 Jan 2027).
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @IsOptional() @IsString() confirm?: string;
}
class RestoreDto {
  @IsString() @Length(5, 1000) note!: string;
}
class ListQuery {
  @IsOptional() @IsIn(['student', 'trainer']) role?: 'student' | 'trainer';
  @IsOptional() @IsIn(['active', 'archived']) state?: 'active' | 'archived';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() id?: string;
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly storage: StorageService,
  ) {}

  private async person(id: string) {
    const u = await this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true, status: true, email: true, lastLoginAt: true, passwordHash: true } });
    if (!u || (u.role !== 'student' && u.role !== 'trainer')) throw new AppError(404, 'NOT_FOUND', 'Student or trainer not found.');
    return u;
  }
  private async log(actor: Session, req: AppRequest, action: string, targetId: string, reason: string | undefined, detail: Record<string, unknown>) {
    const m = metaOf(req);
    await this.audit.record({ action, actorId: actor.userId, actorRole: actor.role, adminRole: actor.adminRole, targetType: 'user', targetId, reason, detail, ip: m.ip, userAgent: m.userAgent, requestId: m.requestId });
  }
  private async saveDoc(file: Upload | undefined) {
    // The reason is enough; a supporting document is optional (owner, 26 Dec).
    if (!file || !file.buffer?.length) return { docKey: null, docName: null, docMime: null, docSize: null };
    if (!DOC_TYPES.test(file.mimetype)) throw new AppError(415, 'DOCUMENT_TYPE', 'The document must be a PDF, PNG/JPG image or Word file.', { field: 'document' });
    if (file.size > MAX_DOC) throw new AppError(413, 'DOCUMENT_TOO_LARGE', 'The document must be 10 MB or smaller.', { field: 'document' });
    const key = `people-docs/${randomUUID()}`;
    await this.storage.use().put(key, file.buffer);
    return { docKey: key, docName: file.originalname.slice(0, 200), docMime: file.mimetype, docSize: file.size };
  }

  async list(q: ListQuery) {
    const role = q.role ?? 'student';
    const archived = q.state === 'archived';
    const users = await this.prisma.user.findMany({
      where: {
        role,
        ...(q.id ? { id: q.id } : {}),
        status: archived ? 'archived' : { notIn: ['archived', 'deleted'] },
        ...(q.q ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }, { displayName: { contains: q.q, mode: 'insensitive' } }, { studentProfile: { name: { contains: q.q, mode: 'insensitive' } } }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true, code: true, email: true, phone: true, status: true, createdAt: true, lastLoginAt: true, displayName: true,
        studentProfile: { select: { name: true, city: true, institutionName: true, institutionId: true } },
        staffProfile: { select: { displayName: true, title: true, speciality: true } },
        enrolments: { where: { status: 'active' }, select: { batch: { select: { code: true } } } },
        entitlements: { where: { key: PAID_KEY, ...liveEntitlement() }, select: { id: true } },
        batchesLed: { select: { code: true } },
      },
    });
    const last = archived ? await this.prisma.personRemoval.findMany({ where: { userId: { in: users.map((u) => u.id) }, action: 'archived' }, orderBy: { createdAt: 'desc' } }) : [];
    // Trainers the admin created who have not accepted the invitation yet (shown so the admin can see they exist).
    const invites = role === 'trainer' && !archived && !q.id
      ? await this.prisma.staffInvite.findMany({
          where: {
            role: 'trainer', acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() },
            ...(q.q ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { displayName: { contains: q.q, mode: 'insensitive' } }] } : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        })
      : [];
    const invBatch = invites.length ? await this.prisma.batch.findMany({ where: { id: { in: invites.flatMap((i) => i.batchIds) } }, select: { id: true, code: true } }) : [];
    const pending = invites
      .filter((i) => !users.some((u) => u.email.toLowerCase() === i.email.toLowerCase()))
      .map((i) => ({
        id: 'invite:' + i.id, invite: true, code: null, email: i.email, phone: i.phone, status: 'invitation_sent', joinedAt: i.createdAt, lastLoginAt: null,
        name: i.displayName, college: null, institutionId: null, city: null, designation: i.title, speciality: i.speciality,
        batches: invBatch.filter((b) => i.batchIds.includes(b.id)).map((b) => b.code), archived: null, inviteExpiresAt: i.expiresAt,
      }));
    return [...pending, ...users.map((u) => {
      const r = last.find((x) => x.userId === u.id);
      return {
        id: u.id, code: u.code, email: u.email, phone: u.phone, status: u.status, joinedAt: u.createdAt, lastLoginAt: u.lastLoginAt,
        name: u.studentProfile?.name ?? u.staffProfile?.displayName ?? u.displayName ?? null,
        paid: u.entitlements.length > 0,
        college: u.studentProfile?.institutionName ?? null, institutionId: u.studentProfile?.institutionId ?? null, city: u.studentProfile?.city ?? null,
        designation: u.staffProfile?.title ?? null, speciality: u.staffProfile?.speciality ?? null,
        batches: role === 'trainer' ? u.batchesLed.map((b) => b.code) : u.enrolments.map((e) => e.batch.code),
        archived: r ? { at: r.createdAt, reasonCode: r.reasonCode, note: r.note, docName: r.docName, id: r.id } : null,
      };
    })];
  }

  async edit(actor: Session, req: AppRequest, id: string, dto: EditPersonDto) {
    const u = await this.person(id);
    if (u.status === 'deleted') throw new AppError(409, 'ERASED', 'This person was erased and cannot be edited.');
    const email = dto.email?.trim().toLowerCase();
    const newEmail = email && email !== u.email.toLowerCase() ? email : undefined;
    if (newEmail) {
      if (u.role !== 'student') throw new AppError(400, 'VALIDATION', 'A trainer\'s sign-in email cannot be changed here.', { field: 'email' });
      if (await this.prisma.user.findUnique({ where: { email: newEmail }, select: { id: true } })) throw new AppError(409, 'EMAIL_TAKEN', 'Another account already uses this email.', { field: 'email' });
    }
    let institutionName: string | null | undefined = dto.institutionId === null ? null : undefined;
    if (dto.institutionId) {
      const i = await this.prisma.institution.findUnique({ where: { id: dto.institutionId } });
      if (!i) throw new AppError(400, 'VALIDATION', 'Choose a college from the list.', { field: 'institutionId' });
      institutionName = i.name;
    }
    await this.prisma.$transaction(async (tx) => {
      // A linked Google account belongs to the old address, so it must not open this account any more.
      if (newEmail) await tx.authIdentity.deleteMany({ where: { userId: id, provider: 'google' } });
      await tx.user.update({ where: { id }, data: { phone: dto.phone, displayName: dto.name ?? undefined, email: newEmail } });
      if (u.role === 'student')
        await tx.studentProfile.update({ where: { userId: id }, data: { name: dto.name ?? undefined, city: dto.city, institutionId: dto.institutionId, institutionName } });
      else
        await tx.staffProfile.upsert({ where: { userId: id }, create: { userId: id, displayName: dto.name, title: dto.designation, speciality: dto.speciality }, update: { displayName: dto.name ?? undefined, title: dto.designation ?? undefined, speciality: dto.speciality ?? undefined } });
    });
    // The old address must stop working at once; the student signs in again with the new one.
    if (newEmail) await this.sessions.revokeAll(id, 'admin_email_changed');
    await this.log(actor, req, `${u.role}.edited`, id, undefined, { fields: Object.keys(dto), ...(newEmail ? { previousEmail: u.email, newEmail } : {}) });
    return { ok: true };
  }

  async archive(actor: Session, req: AppRequest, id: string, dto: RemoveDto, file: Upload | undefined) {
    const u = await this.person(id);
    if (u.status === 'archived') throw new AppError(409, 'ALREADY_ARCHIVED', 'Already archived.');
    if (u.status === 'deleted') throw new AppError(409, 'ERASED', 'This person was erased.');
    if (u.role === 'trainer') {
      const led = await this.prisma.batch.count({ where: { trainerId: id, status: { in: ['planned', 'active'] } } });
      if (led) throw new AppError(409, 'TRAINER_HAS_BATCHES', `This trainer still leads ${led} active batch${led > 1 ? 'es' : ''}. Move them to another trainer first (Batches).`);
    }
    const doc = await this.saveDoc(file);
    // A deleted student also leaves the class lists; restore puts them back into the same batches.
    const batchIds = (await this.prisma.enrolment.findMany({ where: { studentId: id, status: 'active' }, select: { batchId: true } })).map((e) => e.batchId);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: 'archived' } });
      await tx.enrolment.updateMany({ where: { studentId: id, batchId: { in: batchIds } }, data: { status: 'withdrawn' } });
      await tx.personRemoval.create({ data: { userId: id, action: 'archived', reasonCode: dto.reasonCode, note: dto.note?.trim() ?? '', actorId: actor.userId, ...doc } });
    });
    const ended = await this.sessions.revokeAll(id, 'admin_archived');
    await this.log(actor, req, `${u.role}.archived`, id, dto.note?.trim() || dto.reasonCode, { reasonCode: dto.reasonCode, previousStatus: u.status, document: doc.docName, sessionsEnded: ended, batchIds });
    return { ok: true };
  }

  async restore(actor: Session, req: AppRequest, id: string, dto: RestoreDto) {
    const u = await this.person(id);
    if (u.status !== 'archived') throw new AppError(409, 'NOT_ARCHIVED', 'Only archived people can be restored.');
    const status = u.lastLoginAt || u.passwordHash ? 'active' : u.role === 'student' ? 'pending_verification' : 'invited';
    const was = await this.prisma.auditLog.findFirst({ where: { action: `${u.role}.archived`, targetId: id }, orderBy: { at: 'desc' }, select: { detail: true } });
    const batchIds = (was?.detail as { batchIds?: string[] } | null)?.batchIds ?? [];
    await this.prisma.$transaction(async (tx) => {
      await tx.enrolment.updateMany({ where: { studentId: id, status: 'withdrawn', batchId: { in: batchIds } }, data: { status: 'active' } });
      await tx.user.update({ where: { id }, data: { status } });
      await tx.personRemoval.create({ data: { userId: id, action: 'restored', reasonCode: 'restored', note: dto.note, actorId: actor.userId } });
    });
    await this.log(actor, req, `${u.role}.restored`, id, dto.note, { status });
    return { ok: true, status };
  }

  async erase(actor: Session, req: AppRequest, id: string, dto: RemoveDto, file: Upload | undefined) {
    if ((dto.confirm || '').trim().toUpperCase() !== 'ERASE') throw new AppError(400, 'CONFIRM_REQUIRED', 'Type ERASE to confirm. This cannot be undone.', { field: 'confirm' });
    const u = await this.person(id);
    if (u.status === 'deleted') throw new AppError(409, 'ERASED', 'Already erased.');
    if (u.role === 'trainer' && (await this.prisma.batch.count({ where: { trainerId: id, status: { in: ['planned', 'active'] } } })))
      throw new AppError(409, 'TRAINER_HAS_BATCHES', 'Move this trainer\'s active batches to another trainer first.');
    const doc = await this.saveDoc(file);
    await this.sessions.revokeAll(id, 'admin_erased');
    await this.prisma.$transaction(async (tx) => {
      await tx.enrolment.updateMany({ where: { studentId: id, status: 'active' }, data: { status: 'withdrawn' } });
      await tx.user.update({ where: { id }, data: { status: 'deleted', email: `erased-${id}@erased.invalid`, phone: null, displayName: 'Erased user', passwordHash: null, passwordHistory: [] } });
      if (u.role === 'student')
        await tx.studentProfile.updateMany({ where: { userId: id }, data: { name: 'Erased user', city: null, studentNumber: null } });
      else
        await tx.staffProfile.updateMany({ where: { userId: id }, data: { displayName: 'Erased user', bio: null, linkedinUrl: null, certifications: [], languages: [] } });
      await tx.personRemoval.create({ data: { userId: id, action: 'erased', reasonCode: dto.reasonCode, note: dto.note?.trim() ?? '', actorId: actor.userId, ...doc } });
    });
    await this.log(actor, req, `${u.role}.erased`, id, dto.note?.trim() || dto.reasonCode, { reasonCode: dto.reasonCode, document: doc.docName });
    return { ok: true };
  }

  async history(id: string) {
    const rows = await this.prisma.personRemoval.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' } });
    const actors = await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId))] } }, select: { id: true, email: true, displayName: true } });
    return rows.map((r) => ({ id: r.id, action: r.action, reasonCode: r.reasonCode, note: r.note, docName: r.docName, docSize: r.docSize, at: r.createdAt, by: actors.find((a) => a.id === r.actorId)?.displayName || actors.find((a) => a.id === r.actorId)?.email || null }));
  }

  async document(actor: Session, req: AppRequest, rid: string, res: Response) {
    const r = await this.prisma.personRemoval.findUnique({ where: { id: rid } });
    if (!r?.docKey) throw new AppError(404, 'NOT_FOUND', 'No document.');
    const f = await this.storage.use().open(r.docKey);
    await this.log(actor, req, 'person.document_viewed', r.userId, undefined, { removalId: rid, document: r.docName });
    res.setHeader('Content-Type', r.docMime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${(r.docName || 'document').replace(/[^\w. -]/g, '_')}"`);
    res.setHeader('Content-Length', String(f.size));
    f.stream.pipe(res);
  }
}

const docUpload = FileInterceptor('document', { limits: { fileSize: MAX_DOC, files: 1, fields: 6 } });

@ApiTags('admin: people')
@Controller('admin/people')
@Roles('admin')
export class PeopleController {
  constructor(private readonly svc: PeopleService) {}

  @Get() @RequirePermission('students')
  list(@Query() q: ListQuery) { return this.svc.list(q); }

  @Patch(':id') @RequirePermission('students', 'Y')
  edit(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: EditPersonDto, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.edit(s, req, id, dto); }

  @Post(':id/archive') @RequirePermission('students', 'Y') @HttpCode(200) @ApiConsumes('multipart/form-data') @UseInterceptors(docUpload)
  archive(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RemoveDto, @UploadedFile() file: Upload | undefined, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.archive(s, req, id, dto, file); }

  @Post(':id/restore') @RequirePermission('students', 'Y') @HttpCode(200)
  restore(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RestoreDto, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.restore(s, req, id, dto); }

  @Post(':id/erase') @RequirePermission('students', 'Y') @EverydayStepUp('fresh') @HttpCode(200) @ApiConsumes('multipart/form-data') @UseInterceptors(docUpload)
  erase(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: RemoveDto, @UploadedFile() file: Upload | undefined, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.erase(s, req, id, dto, file); }

  @Get(':id/history') @RequirePermission('students')
  history(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.history(id); }

  @Get('documents/:rid') @RequirePermission('students')
  document(@Param('rid', new ParseUUIDPipe()) rid: string, @CurrentSession() s: Session, @Req() req: AppRequest, @Res() res: Response) { return this.svc.document(s, req, rid, res); }
}

@Module({ imports: [IdentityModule, StorageModule], controllers: [PeopleController], providers: [PeopleService] })
export class PeopleModule {}
