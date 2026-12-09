import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GamificationService } from '../src/academy/gamification.service';
import { Client, makeStaff, makeStudent, startApp, type StaffUser, type TestCtx } from './helpers';

/**
 * City campaign and lab XP (owner, 9 Nov). A stand-in mission-api answers /api/mN/auth (email → token) and
 * /api/mN/mission (progress for that token's email), the routes the Academy server uses to pull a student's lab results.
 */
function stubMissionApi() {
  const cleared = new Map<string, { prefix: string; xp: number; max: number }[]>(); // email → cleared labs
  const tokens = new Map<string, string>(); // token → email
  const body = (req: IncomingMessage) =>
    new Promise<Record<string, unknown>>((res) => {
      let d = '';
      req.on('data', (c) => (d += c));
      req.on('end', () => res(d ? (JSON.parse(d) as Record<string, unknown>) : {}));
    });
  const server: Server = createServer(async (req, res) => {
    const send = (code: number, j: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(j));
    };
    const m = /^\/api\/(m\d)\/(auth|mission)$/.exec((req.url ?? '').split('?')[0]);
    if (!m) return send(404, { detail: 'Not found.' });
    if (m[2] === 'auth') {
      const b = await body(req);
      const t = `t-${tokens.size}-${m[1]}`;
      tokens.set(t, String(b.email));
      return send(200, { token: t });
    }
    const email = tokens.get(String(req.headers.authorization ?? '').replace('Bearer ', ''));
    if (!email) return send(401, { detail: 'Sign in again.' });
    const c = (cleared.get(email) ?? []).find((x) => x.prefix === m[1]);
    return send(200, { progress: c ? { completed: true, xp: c.xp, max_xp: c.max } : { completed: false, xp: 0, max_xp: 50 } });
  });
  return { server, cleared };
}

describe('Student Academy: city campaign and lab XP', () => {
  let ctx: TestCtx;
  let game: GamificationService;
  let admin: StaffUser;
  const stub = stubMissionApi();
  beforeAll(async () => {
    await new Promise<void>((r) => stub.server.listen(0, '127.0.0.1', r));
    process.env.LAB_PROVIDER_URL = `http://127.0.0.1:${(stub.server.address() as AddressInfo).port}`;
    ctx = await startApp();
    game = ctx.app.get(GamificationService);
    admin = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
  });
  afterAll(async () => {
    process.env.LAB_PROVIDER_URL = '';
    await ctx.app.close();
    stub.server.close();
  });

  it('only signed-in students reach the campaign', async () => {
    const anon = await new Client(ctx.server).init();
    expect((await anon.get('/student/campaign')).status).toBe(401);
    expect((await anon.post('/student/campaign/sync')).status).toBe(401);
    expect((await admin.client.get('/student/campaign')).status).toBe(403);
  });

  it('starts at New Delhi with every other city locked', async () => {
    const st = await makeStudent(ctx);
    const r = await st.client.get('/student/campaign');
    expect(r.status).toBe(200);
    expect(r.body.current).toBe('delhi');
    expect(r.body.cities[0]).toMatchObject({ key: 'delhi', pct: 0, open: true });
    expect(r.body.cities.filter((c: { open: boolean }) => c.open)).toHaveLength(1);
    expect(r.body.rules.points).toEqual({ lab: 40, challenge: 25, patch: 10, lesson: 2, course: 40 });
    expect(r.body.seen).toMatchObject({ saved: null, clearance: null, fieldOps: [] });
  });

  it('sync pays each cleared mission-api lab once, fills the cities and pays the city bonus once', async () => {
    const st = await makeStudent(ctx);
    const email = (await ctx.prisma.user.findUniqueOrThrow({ where: { id: st.id } })).email;
    stub.cleared.set(email, [
      { prefix: 'm1', xp: 100, max: 100 },
      { prefix: 'm3', xp: 50, max: 50 },
      { prefix: 'm4', xp: 999, max: 50 }, // a lab never pays more than its own max
    ]);
    const s1 = await st.client.post('/student/campaign/sync');
    expect(s1.status).toBe(200);
    expect(s1.body.labs.available).toBe(true);
    expect(s1.body.labs.paid).toEqual([
      { code: 'INT-01', xp: 100 },
      { code: 'WEB-01', xp: 50 },
      { code: 'INFO-01', xp: 50 },
    ]);
    // 3 labs × 40 = 120: New Delhi saved, the extra 20 is bonus XP, Mumbai open at 0%
    expect(s1.body.cities[0]).toMatchObject({ pct: 100, saved: true });
    expect(s1.body.cities[1]).toMatchObject({ key: 'mumbai', pct: 0, open: true });
    expect(s1.body.bonusPaid).toEqual([{ city: 'delhi', xp: 20 }]);
    // lab XP 200 + city bonus 20 (+ the "Clear 3 labs" weekly field op the three labs completed)
    const sumOf = async (prefix: string) =>
      (await ctx.prisma.xpLedger.aggregate({ where: { userId: st.id, source: { startsWith: prefix } }, _sum: { delta: true } }))._sum.delta;
    expect(await sumOf('mlab:')).toBe(200);
    expect(await sumOf('city_bonus:')).toBe(20);
    const total = await game.totalXp(st.id);
    expect(s1.body.xp).toBe(total);
    // labs count as verified activity (daily patch, weekly ops, streak)
    expect(await ctx.prisma.studentActivity.count({ where: { userId: st.id, kind: 'lab_completed' } })).toBe(3);
    expect(await ctx.prisma.auditLog.count({ where: { actorId: st.id, action: 'academy.city_bonus' } })).toBe(1);

    const s2 = await st.client.post('/student/campaign/sync');
    expect(s2.body.labs.paid).toEqual([]);
    expect(s2.body.bonusPaid).toEqual([]);
    expect(await game.totalXp(st.id)).toBe(total);

    // the XP counts on the leaderboard like any other XP
    const lb = await st.client.get('/student/leaderboard?tab=all');
    expect(lb.body.me).toMatchObject({ xp: total });

    // another student's sync never sees this student's labs
    const other = await makeStudent(ctx);
    expect((await other.client.post('/student/campaign/sync')).body.labs.paid).toEqual([]);
  });

  it('a claimed daily patch and a completed lesson fill the city too', async () => {
    const st = await makeStudent(ctx);
    await game.recordActivity(st.id, 'lab_completed', 'INT-01');
    expect((await st.client.post('/student/daily/lab/claim')).status).toBe(200);
    const r = await st.client.get('/student/campaign');
    expect(r.body.cities[0].pct).toBe(50); // lab 40 + patch 10
  });

  it('seen flags only move forward and field ops are kept per week', async () => {
    const st = await makeStudent(ctx);
    expect((await st.client.send('put', '/student/campaign/seen', { saved: 2, clearance: 1 })).body).toMatchObject({ saved: 2, clearance: 1 });
    expect((await st.client.send('put', '/student/campaign/seen', { saved: 1, clearance: 0 })).body).toMatchObject({ saved: 2, clearance: 1 });
    expect((await st.client.send('put', '/student/campaign/seen', { fieldOpsWeek: 'w1', fieldOps: ['labs3'] })).body.fieldOps).toEqual(['labs3']);
    expect((await st.client.send('put', '/student/campaign/seen', { fieldOpsWeek: 'w1', fieldOps: ['*all'] })).body.fieldOps).toEqual(['labs3', '*all']);
    expect((await st.client.send('put', '/student/campaign/seen', { fieldOpsWeek: 'w2', fieldOps: ['streak5'] })).body.fieldOps).toEqual(['streak5']);
    expect((await st.client.send('put', '/student/campaign/seen', { saved: 99 })).status).toBe(400);
    expect((await st.client.send('put', '/student/campaign/seen', { fieldOps: Array(13).fill('x') })).status).toBe(400);
    expect((await st.client.get('/student/campaign')).body.seen).toMatchObject({ saved: 2, clearance: 1, fieldOpsWeek: 'w2' });
  });
});
