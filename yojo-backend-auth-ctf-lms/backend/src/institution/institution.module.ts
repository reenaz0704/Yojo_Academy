import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { AcademyModule } from '../academy/academy.module';
import { StudentReportService } from '../academy/student-report.service';
import { AuditService } from '../audit/audit.service';
import { CurrentSession, Public, RateLimit, RequirePermission, Roles } from '../common/decorators/auth.decorators';
import { AppError } from '../common/errors/app-error';
import type { AppRequest } from '../common/http/request-context';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { metaOf, sendSession } from '../identity/http';
import { IdentityModule } from '../identity/identity.module';
import { LoginService } from '../identity/login.service';
import { PasswordService } from '../identity/password.service';
import { PrismaService } from '../prisma/prisma.service';

/*
 * Institution (college) access — owner, 20 Nov 2026.
 * A college management head signs in (Employee → Institution) and sees, read-only, ONLY the students who picked that
 * college at sign-up. No request/approval step. Every sign-in, view and download is written to the audit log, and the
 * Yojo Admin console shows each college's logins and activity. The institution scope is enforced here on the server.
 */

type Session = NonNullable<AppRequest['session']>;
const MAX_FAILED = 8;

class InstitutionLoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(8, 200) password!: string;
}
class CreateInstitutionDto {
  @IsString() @Length(2, 160) name!: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(120) contactName?: string;
}
class CreateInstitutionAccountDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @Length(2, 120) name!: string;
  @IsString() @Length(10, 200) password!: string;
}
class ActivityQuery {
  @IsOptional() @IsString() institutionId?: string;
}
class DownloadDto {
  @IsString() @Length(2, 40) what!: string;
  @IsString() @Length(2, 10) format!: string;
}

@Injectable()
export class InstitutionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly login: LoginService,
    private readonly audit: AuditService,
    private readonly reports: StudentReportService,
  ) {}

  /* ---------- sign-in ---------- */
  async signIn(dto: InstitutionLoginDto, meta: ReturnType<typeof metaOf>) {
    const email = dto.email.trim().toLowerCase();
    const u = await this.prisma.user.findUnique({ where: { email } });
    const bad = () => new AppError(401, 'INVALID_LOGIN', 'Email or password is not correct.');
    if (!u || u.role !== 'institution' || !u.institutionId) {
      await this.passwords.verify(null, dto.password); // same timing whether or not the account exists
      throw bad();
    }
    this.login.assertCanSignIn(u);
    if (u.lockedUntil && u.lockedUntil > new Date())
      throw new AppError(429, 'ACCOUNT_LOCKED', 'Too many attempts. Try again in 15 minutes.');
    if (!(await this.passwords.verify(u.passwordHash, dto.password))) {
      const n = u.failedLogins + 1;
      await this.prisma.user.update({ where: { id: u.id }, data: { failedLogins: n, lockedUntil: n >= MAX_FAILED ? new Date(Date.now() + 15 * 60_000) : null } });
      await this.audit.record({ action: 'institution.login_failed', actorId: u.id, actorRole: 'institution', targetType: 'institution', targetId: u.institutionId, detail: {}, ip: meta.ip, userAgent: meta.userAgent, requestId: meta.requestId });
      throw bad();
    }
    return this.login.start(u, 'full', meta, 'institution.login', { detail: { institutionId: u.institutionId } });
  }

  private async me(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { institutionId: true, displayName: true, email: true, institution: { select: { id: true, name: true, city: true } } } });
    if (!u?.institutionId || !u.institution) throw new AppError(403, 'NO_INSTITUTION', 'This login is not linked to a college.');
    return u as typeof u & { institutionId: string; institution: { id: string; name: string; city: string | null } };
  }

  private log(s: Session, req: AppRequest, action: string, institutionId: string, detail: Record<string, unknown> = {}, targetId?: string) {
    const m = metaOf(req);
    return this.audit.record({ action, actorId: s.userId, actorRole: 'institution', targetType: targetId ? 'user' : 'institution', targetId: targetId ?? institutionId, detail: { institutionId, ...detail }, ip: m.ip, userAgent: m.userAgent, requestId: m.requestId });
  }

  /* ---------- data (scoped to the signed-in college) ---------- */
  async overview(s: Session, req: AppRequest) {
    const me = await this.me(s.userId);
    const rows = await this.students(s, req, true);
    const n = rows.length;
    const avg = (f: (r: (typeof rows)[number]) => number | null) => {
      const v = rows.map(f).filter((x): x is number => x != null);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    };
    const week = Date.now() - 7 * 86_400_000;
    await this.log(s, req, 'institution.view', me.institutionId, { page: 'overview' });
    return {
      institution: me.institution,
      user: { name: me.displayName, email: me.email },
      totals: {
        students: n,
        activeThisWeek: rows.filter((r) => r.lastActive && +new Date(r.lastActive) > week).length,
        avgAttendance: avg((r) => r.attendancePct),
        labsCleared: rows.reduce((a, r) => a + r.labsCleared, 0),
        ctfParticipants: rows.filter((r) => r.ctfEvents > 0).length,
        avgPlacement: avg((r) => r.placementPct),
        certificates: rows.reduce((a, r) => a + r.certificates, 0),
      },
      byTrack: ['Offensive', 'Defensive', 'GRC'].map((t) => ({ track: t, students: rows.filter((r) => r.track === t).length })),
      attention: rows.filter((r) => (r.attendancePct != null && r.attendancePct < 75) || !r.lastActive || +new Date(r.lastActive) < week).slice(0, 15),
    };
  }

  async students(s: Session, req: AppRequest, silent = false) {
    const me = await this.me(s.userId);
    const users = await this.prisma.user.findMany({
      where: { role: 'student', status: { notIn: ['archived', 'deleted'] }, studentProfile: { institutionId: me.institutionId } },
      orderBy: { createdAt: 'asc' },
      take: 2000,
      select: {
        id: true, code: true, email: true, lastLoginAt: true, createdAt: true,
        studentProfile: { select: { name: true, stream: true, gradYear: true, city: true } },
        enrolments: { where: { status: 'active' }, select: { batch: { select: { code: true } } } },
      },
    });
    const ids = users.map((u) => u.id);
    // Attendance follows the student page's rule: marked classes that count and have ended, excused left out.
    const [xp, att, labs, ctf, certs, career] = await Promise.all([
      this.prisma.xpLedger.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _sum: { delta: true } }),
      this.prisma.$queryRaw<{ student_id: string; total: bigint; ok: bigint }[]>`
        SELECT a.student_id::text AS student_id, COUNT(*) AS total, COUNT(*) FILTER (WHERE a.mark IN ('present','late')) AS ok
        FROM attendance a
        JOIN class_sessions s ON s.id = a.session_id AND s.counts_for_attendance AND s.status = 'scheduled'
          AND s.ends_at <= now() AND s.starts_at >= now() - interval '365 days'
        JOIN enrolments e ON e.batch_id = s.batch_id AND e.student_id = a.student_id AND e.status = 'active'
        WHERE a.student_id = ANY(${ids}::uuid[]) AND a.mark <> 'excused' GROUP BY a.student_id`.catch(() => []),
      this.prisma.$queryRaw<{ userId: string; n: bigint }[]>`
        SELECT user_id::text AS "userId", COUNT(DISTINCT ref_id) AS n FROM student_activity WHERE user_id = ANY(${ids}::uuid[]) AND kind = 'lab_completed' GROUP BY user_id`.catch(() => []),
      this.prisma.ctfRegistration.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _count: { _all: true } }),
      this.prisma.certificate.groupBy({ by: ['userId'], where: { userId: { in: ids }, revokedAt: null }, _count: { _all: true } }).catch(() => []),
      this.prisma.$queryRaw<{ user_id: string; chosen_path: string | null }[]>`
        SELECT DISTINCT ON (user_id) user_id::text AS user_id, chosen_path FROM career_path_results WHERE user_id = ANY(${ids}::uuid[]) ORDER BY user_id, created_at DESC`.catch(() => []),
    ]);
    const m = <T extends { userId: string }>(a: T[]) => new Map(a.map((x) => [x.userId, x]));
    const xpM = m(xp), labsM = new Map(labs.map((l) => [l.userId, Number(l.n)])), ctfM = m(ctf), certM = m(certs as { userId: string; _count: { _all: number } }[]);
    const attM = new Map(att.map((a) => [a.student_id, a]));
    const pathM = new Map(career.map((c) => [c.user_id, c.chosen_path]));
    const rows = users.map((u) => {
      const a = attM.get(u.id);
      return {
        id: u.id,
        code: u.code,
        name: u.studentProfile?.name ?? null,
        email: u.email,
        branch: u.studentProfile?.stream ?? null,
        gradYear: u.studentProfile?.gradYear ?? null,
        batches: u.enrolments.map((e) => e.batch.code),
        track: pathM.get(u.id) ?? null,
        xp: xpM.get(u.id)?._sum.delta ?? 0,
        classesAttended: a ? Number(a.ok) : 0,
        classesMarked: a ? Number(a.total) : 0,
        attendancePct: a && Number(a.total) ? Math.round((100 * Number(a.ok)) / Number(a.total)) : null,
        labsCleared: labsM.get(u.id) ?? 0,
        ctfEvents: ctfM.get(u.id)?._count._all ?? 0,
        certificates: certM.get(u.id)?._count._all ?? 0,
        placementPct: null as number | null,
        lastActive: u.lastLoginAt,
        joinedAt: u.createdAt,
      };
    });
    if (!silent) await this.log(s, req, 'institution.view', me.institutionId, { page: 'students', count: rows.length });
    return rows;
  }

  async student(s: Session, req: AppRequest, id: string) {
    const me = await this.me(s.userId);
    const own = await this.prisma.studentProfile.findFirst({ where: { userId: id, institutionId: me.institutionId }, select: { userId: true } });
    if (!own) throw new AppError(404, 'NOT_FOUND', 'Student not found.');
    const r = (await this.reports.report({ userId: s.userId, ...metaOf(req) }, id)) as Record<string, unknown> & {
      profile?: Record<string, unknown>; remarks?: { kind: string }[];
    };
    // Read-only college view: no contact numbers, guardian details, trainer private notes or internal requests.
    if (r.profile) { delete r.profile.phone; delete r.profile.guardian; delete r.profile.dob; }
    r.remarks = (r.remarks ?? []).filter((x) => x.kind === 'remark');
    delete (r as Record<string, unknown>).requests;
    await this.log(s, req, 'institution.view_student', me.institutionId, {}, id);
    return r;
  }

  async downloaded(s: Session, req: AppRequest, dto: DownloadDto) {
    const me = await this.me(s.userId);
    await this.log(s, req, 'institution.download', me.institutionId, { what: dto.what, format: dto.format });
    return { ok: true };
  }

  /* ---------- Yojo admin side ---------- */
  async adminList() {
    const list = await this.prisma.institution.findMany({
      where: { isYojo: false },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, city: true, contactName: true, emailDomain: true, createdAt: true, _count: { select: { students: true } },
        accounts: { select: { id: true, email: true, displayName: true, status: true, lastLoginAt: true } } },
    });
    return list.map((i) => ({ ...i, students: i._count.students }));
  }
  async adminCreate(actor: Session, req: AppRequest, dto: CreateInstitutionDto) {
    const i = await this.prisma.institution.create({ data: { name: dto.name.trim(), city: dto.city?.trim() || null, contactName: dto.contactName?.trim() || null } });
    const m = metaOf(req);
    await this.audit.record({ action: 'institution.created', actorId: actor.userId, actorRole: actor.role, targetType: 'institution', targetId: i.id, detail: { name: i.name }, ip: m.ip, userAgent: m.userAgent, requestId: m.requestId });
    return i;
  }
  async adminCreateAccount(actor: Session, req: AppRequest, institutionId: string, dto: CreateInstitutionAccountDto) {
    const inst = await this.prisma.institution.findUnique({ where: { id: institutionId } });
    if (!inst) throw new AppError(404, 'NOT_FOUND', 'College not found.');
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    await this.passwords.assertAcceptable(dto.password, [], email);
    const u = await this.prisma.user.create({
      data: { email, role: 'institution', status: 'active', origin: 'staff', displayName: dto.name.trim(), passwordHash: await this.passwords.hash(dto.password), passwordChangedAt: new Date(), institutionId },
      select: { id: true, email: true, displayName: true },
    });
    const m = metaOf(req);
    await this.audit.record({ action: 'institution.account_created', actorId: actor.userId, actorRole: actor.role, targetType: 'user', targetId: u.id, detail: { institutionId, email }, ip: m.ip, userAgent: m.userAgent, requestId: m.requestId });
    return u;
  }
  async adminActivity(institutionId?: string) {
    const rows = await this.prisma.auditLog.findMany({
      where: { action: { startsWith: 'institution.' }, ...(institutionId ? { detail: { path: ['institutionId'], equals: institutionId } } : {}) },
      orderBy: { at: 'desc' },
      take: 300,
      select: { id: true, action: true, actorId: true, targetId: true, detail: true, at: true },
    });
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.actorId).filter(Boolean) as string[])] } }, select: { id: true, email: true, displayName: true, institution: { select: { name: true } } } });
    const by = new Map(users.map((u) => [u.id, u]));
    return rows.map((r) => ({ ...r, actor: r.actorId ? by.get(r.actorId) ?? null : null }));
  }
  publicList() {
    return this.prisma.institution.findMany({ where: { isYojo: false }, orderBy: { name: 'asc' }, select: { id: true, name: true, city: true } });
  }
}

@ApiTags('institution')
@Controller()
export class InstitutionController {
  constructor(
    private readonly svc: InstitutionService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  @Get('public/institutions')
  @Public()
  list() {
    return this.svc.publicList();
  }

  @Post('auth/institution/login')
  @Public()
  @RateLimit('staff_login_ip')
  @HttpCode(200)
  async signIn(@Body() dto: InstitutionLoginDto, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    const s = await this.svc.signIn(dto, metaOf(req));
    return sendSession(res, this.cfg, s);
  }

  @Get('institution/overview') @Roles('institution')
  overview(@CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.overview(s, req); }

  @Get('institution/students') @Roles('institution')
  students(@CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.students(s, req); }

  @Get('institution/students/:id') @Roles('institution')
  student(@Param('id', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.student(s, req, id); }

  @Post('institution/downloads') @Roles('institution') @HttpCode(200)
  downloaded(@Body() dto: DownloadDto, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.downloaded(s, req, dto); }

  @Get('admin/institutions') @Roles('admin') @RequirePermission('students')
  adminList() { return this.svc.adminList(); }

  @Post('admin/institutions') @Roles('admin') @RequirePermission('students')
  adminCreate(@Body() dto: CreateInstitutionDto, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.adminCreate(s, req, dto); }

  @Post('admin/institutions/:id/accounts') @Roles('admin') @RequirePermission('students')
  adminAccount(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: CreateInstitutionAccountDto, @CurrentSession() s: Session, @Req() req: AppRequest) { return this.svc.adminCreateAccount(s, req, id, dto); }

  @Get('admin/institutions/activity') @Roles('admin') @RequirePermission('students')
  adminActivity(@Query() q: ActivityQuery) { return this.svc.adminActivity(q.institutionId); }
}

@Module({ imports: [IdentityModule, AcademyModule], controllers: [InstitutionController], providers: [InstitutionService] })
export class InstitutionModule {}
