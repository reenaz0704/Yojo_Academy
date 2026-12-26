import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import type { RequestMeta } from '../identity/types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CAMPAIGN_POINTS,
  CITY_BONUS_MAX,
  CITY_POINTS,
  LAB_XP_MAX,
  MISSION_API_LABS,
  clearanceOf,
  replayCampaign,
  type CampaignEvent,
} from './campaign';
import { CoursesService } from './courses.service';
import { GamificationService } from './gamification.service';

interface MissionProgress {
  completed?: boolean;
  xp?: number;
  max_xp?: number;
}

/**
 * City campaign and lab XP (owner, 9 Nov).
 * - Lab XP: the practical labs run in mission-api, which keeps its own progress per student email. On sync the server
 *   asks mission-api for this student's progress (the email comes from the session, never from the request) and pays
 *   each cleared lab once into the XP ledger (source mlab:<code>, capped at LAB_XP_MAX). It also records the lab as a
 *   verified activity, so it counts for the daily patch, weekly field ops, streak and achievements.
 * - Campaign: city bars are replayed from verified events (campaign.ts). Bonus XP for points past a full bar is paid
 *   by the server once per city (source city_bonus:<city>).
 * - Seen flags: which celebrations the student has already been shown, so they do not repeat on another device.
 */
@Injectable()
export class CampaignService {
  private readonly log = new Logger(CampaignService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly game: GamificationService,
    private readonly courses: CoursesService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  // ───────────── labs from mission-api ─────────────

  private async missionProgress(base: string, prefix: string, userId: string): Promise<MissionProgress | null> {
    const path = `/api/${prefix}/mission`;
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', this.cfg.MISSION_SERVICE_SECRET ?? '')
      .update(`${userId}|${ts}|GET|${path}`)
      .digest('hex');
    const r = await fetch(new URL(path, base), {
      headers: { 'X-Academy-User': userId, 'X-Academy-Ts': ts, 'X-Academy-Sig': sig },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return null;
    const d = (await r.json()) as { progress?: MissionProgress };
    return d.progress ?? null;
  }

  /** Pays every cleared mission-api lab once. Returns the labs paid now and whether the lab service answered. */
  async syncLabs(userId: string) {
    const base = this.cfg.LAB_PROVIDER_URL;
    if (!base || !this.cfg.MISSION_SERVICE_SECRET)
      return { available: false, paid: [] as { code: string; xp: number }[] };
    const results = await Promise.all(
      MISSION_API_LABS.map(async ([prefix, code]) => {
        try {
          return { code, p: await this.missionProgress(base, prefix, userId) };
        } catch (e) {
          this.log.debug(`lab sync ${code}: ${(e as Error).message}`);
          return { code, p: null, failed: true };
        }
      }),
    );
    const paid: { code: string; xp: number }[] = [];
    for (const r of results) {
      if (!r.p?.completed) continue;
      const xp = Math.max(
        1,
        Math.min(LAB_XP_MAX, Math.floor(Number(r.p.max_xp) || LAB_XP_MAX), Math.floor(Number(r.p.xp) || 0)),
      );
      const ok = await this.game.award({
        userId,
        delta: xp,
        source: `mlab:${r.code}`,
        reason: `Lab cleared: ${r.code}`,
        qualifies: true,
      });
      if (!ok) continue;
      await this.game.recordActivity(userId, 'lab_completed', r.code);
      paid.push({ code: r.code, xp });
    }
    if (paid.length) await this.game.afterChange(userId);
    return { available: results.some((r) => !('failed' in r)), paid };
  }

  // ───────────── campaign ─────────────

  /** Every verified event that fills a city, with the time it happened. */
  async events(userId: string): Promise<CampaignEvent[]> {
    const [labs, attempts, patches, lessons, courses] = await Promise.all([
      this.prisma.studentActivity.findMany({
        where: { userId, kind: 'lab_completed' },
        orderBy: { at: 'asc' },
        select: { refId: true, at: true },
      }),
      this.prisma.attempt.findMany({
        where: { studentId: userId, submittedAt: { not: null } },
        orderBy: { submittedAt: 'asc' },
        select: { assessmentId: true, submittedAt: true },
      }),
      this.prisma.xpLedger.findMany({
        where: { userId, source: { startsWith: 'daily:' } },
        select: { source: true, createdAt: true },
      }),
      this.prisma.lessonProgress.findMany({
        where: { userId, completedAt: { not: null } },
        select: { lessonId: true, completedAt: true },
      }),
      this.courses.completedCourseTimes(userId),
    ]);
    const out: CampaignEvent[] = [];
    const once = new Set<string>();
    const push = (kind: CampaignEvent['kind'], id: string, at: Date) => {
      if (once.has(`${kind}:${id}`)) return;
      once.add(`${kind}:${id}`);
      out.push({ kind, id, at });
    };
    labs.forEach((l) => push('lab', l.refId, l.at));
    attempts.forEach((a) => push('challenge', a.assessmentId, a.submittedAt!));
    patches.forEach((p) => push('patch', p.source, p.createdAt));
    lessons.forEach((l) => push('lesson', l.lessonId, l.completedAt!));
    courses.forEach((c) => push('course', c.courseId, c.at));
    return out;
  }

  /** The campaign as the dashboard shows it. Read only: nothing is paid here. */
  async state(userId: string) {
    const [events, xp, seen, bonusRows] = await Promise.all([
      this.events(userId),
      this.game.totalXp(userId),
      this.prisma.studentCampaign.findUnique({ where: { userId } }),
      this.prisma.xpLedger.findMany({
        where: { userId, source: { startsWith: 'city_bonus:' } },
        select: { source: true, delta: true },
      }),
    ]);
    const r = replayCampaign(events);
    return {
      rules: { cityPoints: CITY_POINTS, points: CAMPAIGN_POINTS, bonusMax: CITY_BONUS_MAX },
      cities: r.cities,
      saved: r.saved,
      current: r.current,
      bonus: Object.fromEntries(bonusRows.map((b) => [b.source.slice('city_bonus:'.length), b.delta])),
      bonusDue: r.bonusBy,
      xp,
      clearance: clearanceOf(xp),
      seen: {
        saved: seen?.seenSaved ?? null,
        clearance: seen?.seenClearance ?? null,
        fieldOpsWeek: seen?.fieldOpsWeek ?? null,
        fieldOps: seen?.fieldOpsSeen ?? [],
      },
    };
  }

  /** Pulls lab results, pays any city bonus not paid yet (once per city), and returns the campaign. */
  async sync(userId: string, meta: RequestMeta) {
    const labs = await this.syncLabs(userId);
    const r = replayCampaign(await this.events(userId));
    const bonusPaid: { city: string; xp: number }[] = [];
    for (const [city, pts] of Object.entries(r.bonusBy)) {
      const xp = Math.min(CITY_BONUS_MAX, pts ?? 0);
      if (xp < 1) continue;
      const ok = await this.game.award({
        userId,
        delta: xp,
        source: `city_bonus:${city}`,
        reason: `City campaign bonus: ${city} fully secured`,
      });
      if (!ok) continue;
      bonusPaid.push({ city, xp });
      await this.audit.record({
        action: 'academy.city_bonus',
        actorId: userId,
        actorRole: 'student',
        targetType: 'city',
        targetId: city,
        detail: { xp },
        ip: meta.ip,
        requestId: meta.requestId,
      });
    }
    return { ...(await this.state(userId)), labs, bonusPaid };
  }

  /** Records which celebrations were shown. Counts only move forward; field ops are kept for the current week. */
  async markSeen(
    userId: string,
    s: { saved?: number; clearance?: number; fieldOpsWeek?: string; fieldOps?: string[] },
  ) {
    const cur = await this.prisma.studentCampaign.findUnique({ where: { userId } });
    const data = {
      seenSaved: Math.max(cur?.seenSaved ?? 0, s.saved ?? 0),
      seenClearance:
        s.clearance === undefined ? (cur?.seenClearance ?? null) : Math.max(cur?.seenClearance ?? 0, s.clearance),
      fieldOpsWeek: s.fieldOpsWeek ?? cur?.fieldOpsWeek ?? null,
      fieldOpsSeen:
        s.fieldOps === undefined
          ? (cur?.fieldOpsSeen ?? [])
          : [
              ...new Set([
                ...(s.fieldOpsWeek && s.fieldOpsWeek !== cur?.fieldOpsWeek ? [] : (cur?.fieldOpsSeen ?? [])),
                ...s.fieldOps,
              ]),
            ].slice(0, 12),
    };
    await this.prisma.studentCampaign.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return {
      saved: data.seenSaved,
      clearance: data.seenClearance,
      fieldOpsWeek: data.fieldOpsWeek,
      fieldOps: data.fieldOpsSeen,
    };
  }
}
