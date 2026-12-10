import { Injectable } from '@nestjs/common';
import { Prisma, type AdvertPlacement } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { checkContent } from '../storage/content-rules';
import type { Actor } from './submissions.service';

export const ADVERT_PLACEMENTS = ['side', 'popup', 'both'] as const;
/** Poster uploads: PNG, JPEG or WebP, checked by content (not just the name), up to 3 MB. */
export const ADVERT_MAX_BYTES = 3 * 1024 * 1024;

export type AdvertInput = {
  title?: string;
  caption?: string;
  linkUrl?: string;
  linkLabel?: string;
  placement?: AdvertPlacement;
  active?: boolean;
  sortOrder?: number;
  startsAt?: Date | null;
  endsAt?: Date | null;
};
export type AdvertImage = { originalname: string; mimetype: string; size: number; buffer: Buffer };

const adminSelect = {
  id: true,
  title: true,
  caption: true,
  linkUrl: true,
  linkLabel: true,
  placement: true,
  active: true,
  sortOrder: true,
  startsAt: true,
  endsAt: true,
  imagePath: true,
  imageMime: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AdvertSelect;
type AdminRow = Prisma.AdvertGetPayload<{ select: typeof adminSelect }>;

/** A link must stay on this site (#section, /page.html) or be a plain https:// address. No javascript:, data: etc. */
export function safeLink(v: string): string {
  const s = v.trim();
  if (!s) return '';
  if (/^#[A-Za-z0-9/_-]{0,120}$/.test(s)) return s;
  if (/^\/(?!\/)[A-Za-z0-9._~\-/?=&#%]{0,300}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' && !u.username && !u.password && s.length <= 500) return u.toString();
  } catch {
    /* fall through */
  }
  throw Errors.validation('Link: a page of this site (like #training or /login.html) or an https:// address.', 'linkUrl');
}

/** Site posters shipped with the frontend: a plain path under assets/adverts/. */
export const safeImagePath = (v: string) => /^assets\/adverts\/[a-z0-9][a-z0-9._-]{0,80}\.(png|jpe?g|webp)$/.test(v);

@Injectable()
export class AdvertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Public: active adverts inside their dates, in display order. Never returns drafts or the stored bytes. */
  async live() {
    const now = new Date();
    const rows = await this.prisma.advert.findMany({
      where: {
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
        NOT: { imagePath: null, imageMime: null },
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: adminSelect,
      take: 24,
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        title: r.title,
        caption: r.caption,
        linkUrl: r.linkUrl,
        linkLabel: r.linkLabel,
        placement: r.placement,
        image: imageUrl(r),
      })),
    };
  }

  /** Public: the bytes of an uploaded poster of a live advert. */
  async image(id: string) {
    const r = await this.prisma.advert.findFirst({
      where: { id, imageData: { not: null } },
      select: { imageData: true, imageMime: true },
    });
    if (!r?.imageData || !r.imageMime) throw Errors.notFound('No such poster.');
    return { data: Buffer.from(r.imageData), mime: r.imageMime };
  }

  list() {
    return this.prisma.advert
      .findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: adminSelect, take: 200 })
      .then((rows) => ({ items: rows.map((r) => ({ ...r, image: imageUrl(r, true) })) }));
  }

  async create(input: AdvertInput, file: AdvertImage | undefined, actor: Actor) {
    if (!input.title?.trim()) throw Errors.validation('Give the advert a title.', 'title');
    if (!file) throw Errors.validation('Choose a poster image (PNG, JPG or WebP).', 'image');
    const img = poster(file);
    checkDates(input.startsAt ?? null, input.endsAt ?? null);
    const row = await this.prisma.advert.create({
      data: {
        ...(fields(input) as Prisma.AdvertUncheckedCreateInput),
        title: input.title.trim(),
        ...img,
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      select: adminSelect,
    });
    await this.log('admin.advert.created', row.id, actor, { title: row.title, placement: row.placement });
    return { ...row, image: imageUrl(row, true) };
  }

  async patch(id: string, input: AdvertInput, file: AdvertImage | undefined, actor: Actor) {
    const cur = await this.prisma.advert.findUnique({ where: { id }, select: { startsAt: true, endsAt: true } });
    if (!cur) throw Errors.notFound('No advert with that ID.');
    if (input.title !== undefined && !input.title.trim()) throw Errors.validation('Give the advert a title.', 'title');
    checkDates(
      input.startsAt !== undefined ? input.startsAt : cur.startsAt,
      input.endsAt !== undefined ? input.endsAt : cur.endsAt,
    );
    const row = await this.prisma.advert.update({
      where: { id },
      data: {
        ...fields(input),
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(file ? poster(file) : {}),
        updatedById: actor.userId,
      },
      select: adminSelect,
    });
    await this.log('admin.advert.updated', id, actor, { fields: Object.keys(input), image: !!file });
    return { ...row, image: imageUrl(row, true) };
  }

  async remove(id: string, actor: Actor) {
    const cur = await this.prisma.advert.findUnique({ where: { id }, select: { title: true } });
    if (!cur) throw Errors.notFound('No advert with that ID.');
    await this.prisma.advert.delete({ where: { id } });
    await this.log('admin.advert.deleted', id, actor, { title: cur.title });
  }

  private log(action: string, id: string, actor: Actor, detail: Record<string, unknown>) {
    return this.audit.record({
      action,
      actorId: actor.userId,
      actorRole: 'admin',
      targetType: 'advert',
      targetId: id,
      detail,
      ip: actor.ip,
      requestId: actor.requestId,
    });
  }
}

function fields(i: AdvertInput): Prisma.AdvertUpdateInput {
  return {
    ...(i.caption !== undefined ? { caption: i.caption.trim() } : {}),
    ...(i.linkUrl !== undefined ? { linkUrl: safeLink(i.linkUrl) } : {}),
    ...(i.linkLabel !== undefined ? { linkLabel: i.linkLabel.trim() } : {}),
    ...(i.placement !== undefined ? { placement: i.placement } : {}),
    ...(i.active !== undefined ? { active: i.active } : {}),
    ...(i.sortOrder !== undefined ? { sortOrder: i.sortOrder } : {}),
    ...(i.startsAt !== undefined ? { startsAt: i.startsAt } : {}),
    ...(i.endsAt !== undefined ? { endsAt: i.endsAt } : {}),
  } as Prisma.AdvertUpdateInput;
}

function poster(file: AdvertImage) {
  if (file.size > ADVERT_MAX_BYTES)
    throw Errors.validation('The poster is too large: up to 3 MB. Save it as JPG or WebP to make it smaller.', 'image');
  const c = checkContent('image', file.originalname, file.mimetype, file.buffer);
  if (!c.ok) throw Errors.validation(c.reason, 'image');
  if (c.ext === 'gif') throw Errors.validation('Posters can be PNG, JPG or WebP.', 'image');
  return { imageData: new Uint8Array(file.buffer), imageMime: c.mime, imagePath: null };
}

function checkDates(a: Date | null, b: Date | null) {
  if (a && b && b <= a) throw new AppError(400, 'VALIDATION', 'The end date must be after the start date.', { field: 'endsAt' });
}

function imageUrl(r: Pick<AdminRow, 'id' | 'imagePath' | 'imageMime' | 'updatedAt'>, admin = false) {
  if (r.imageMime) return `/api/v1/public/adverts/${r.id}/image?v=${r.updatedAt.getTime()}${admin ? '&a=1' : ''}`;
  return r.imagePath && safeImagePath(r.imagePath) ? r.imagePath : null;
}
