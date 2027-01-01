import { Client, makeStaff, makeStudent, startApp, totp, type StaffUser, type TestCtx } from './helpers';

/** Admin takes attendance for a batch, and the college sees the same numbers for its own students only. */
describe('Batches: admin attendance and the college dashboard', () => {
  let ctx: TestCtx, admin: StaffUser, trainer: StaffUser, college: Client;
  let a: Awaited<ReturnType<typeof makeStudent>>, b: typeof a, other: typeof a;
  let batchId = '';
  const H = 3600_000;
  const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
  const add = (title: string, from: number, to: number) =>
    admin.client.post('/admin/sessions', { batchId, type: 'class', title, startsAt: iso(from), endsAt: iso(to) });
  const mark = (sid: string, marks: object[], reason = 'Attendance taken by admin') =>
    admin.client.send('put', `/admin/sessions/${sid}/attendance`, { marks, reason });
  const row = async (id: string) =>
    (await college.get('/institution/students')).body.find((x: { id: string }) => x.id === id);

  beforeAll(async () => {
    ctx = await startApp();
    admin = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    trainer = await makeStaff(ctx, 'trainer', { capability: 'trainer' });
    [a, b, other] = [await makeStudent(ctx), await makeStudent(ctx), await makeStudent(ctx)];
    const inst = (await admin.client.post('/admin/institutions', { name: `Test College ${Date.now()}` })).body;
    for (const s of [a, b])
      await ctx.prisma.studentProfile.upsert({
        where: { userId: s.id },
        create: { userId: s.id, institutionId: inst.id },
        update: { institutionId: inst.id },
      });
    const email = `head.${Date.now()}@college.demo`;
    const password = 'Quiet-River-Lamp-58';
    expect((await admin.client.post(`/admin/institutions/${inst.id}/accounts`, { name: 'Head', email, password })).status).toBe(201);
    college = await new Client(ctx.server).init();
    expect((await college.post('/auth/institution/login', { email, password })).status).toBe(200);
    const r = await admin.client.post('/admin/batches', { code: `ATT-${Date.now().toString(36)}`, name: 'College batch', status: 'active' });
    expect(r.status).toBe(201);
    batchId = r.body.id;
    for (const s of [a, b, other])
      expect((await admin.client.post(`/admin/students/${s.id}/enrolments`, { batchId })).status).toBe(201);
  });
  afterAll(async () => ctx.app.close());

  it('admin adds past classes, marks them and the college sees the same percentage', async () => {
    const [one, two, three] = [await add('One', -9 * H, -8 * H), await add('Two', -7 * H, -6 * H), await add('Three', -5 * H, -4 * H)];
    expect([one.status, two.status, three.status]).toEqual([201, 201, 201]);
    expect((await mark(one.body.id, [{ studentId: a.id, mark: 'present' }, { studentId: b.id, mark: 'absent' }, { studentId: other.id, mark: 'present' }])).status).toBe(200);
    await mark(two.body.id, [{ studentId: a.id, mark: 'late' }, { studentId: b.id, mark: 'present' }]);
    await mark(three.body.id, [{ studentId: a.id, mark: 'excused' }, { studentId: b.id, mark: 'absent' }]);
    expect(await row(a.id)).toMatchObject({ attendancePct: 100, classesAttended: 2, classesMarked: 2 });
    expect(await row(b.id)).toMatchObject({ attendancePct: 33, classesAttended: 1, classesMarked: 3 });
    expect(await row(other.id)).toBeUndefined();
    const o = (await admin.client.get(`/admin/lms/batches/${batchId}/overview`)).body.students;
    expect(o.find((x: { studentId: string }) => x.studentId === b.id).attendance.pct).toBe(33);
    expect((await college.get(`/institution/students/${b.id}`)).body.attendance.pct).toBe(33);
    expect((await college.get(`/institution/students/${other.id}`)).status).toBe(404);
    const list = (await admin.client.get(`/admin/batches/${batchId}/sessions`)).body;
    expect(list.map((s: { title: string; marked: number; attended: number }) => [s.title, s.marked, s.attended])).toEqual([['Three', 2, 0], ['Two', 2, 2], ['One', 3, 2]]);
  });

  it('a class that has not started cannot be marked, and a running one counts after it ends', async () => {
    const later = await add('Later', 30 * H, 31 * H);
    expect((await mark(later.body.id, [{ studentId: a.id, mark: 'present' }])).status).toBe(409);
    const running = await add('Running', -60_000, H);
    expect((await mark(running.body.id, [{ studentId: b.id, mark: 'present' }])).status).toBe(200);
    expect((await row(b.id)).classesMarked).toBe(3);
  });

  it('a removed student leaves the batch and comes back with the saved marks', async () => {
    const url = `/admin/students/${b.id}/enrolments/${batchId}`;
    expect((await admin.client.send('delete', url)).status).toBe(200);
    expect((await admin.client.send('delete', url)).status).toBe(404);
    expect(await row(b.id)).toMatchObject({ attendancePct: null, batches: [] });
    const bs = (await admin.client.get('/admin/batches')).body.items;
    expect(bs.find((x: { id: string }) => x.id === batchId)._count.enrolments).toBe(2);
    await admin.client.post(`/admin/students/${b.id}/enrolments`, { batchId });
    expect((await row(b.id)).attendancePct).toBe(33);
  });

  it('only admins reach the new routes', async () => {
    for (const c of [trainer.client, a.client, college]) {
      expect((await c.get(`/admin/batches/${batchId}/sessions`)).status).toBe(403);
      expect((await c.send('delete', `/admin/students/${a.id}/enrolments/${batchId}`)).status).toBe(403);
    }
  });

  it('a trainer is assigned and removed; a student is archived and erased without a description or a file', async () => {
    expect((await admin.client.send('patch', `/admin/batches/${batchId}`, { trainerId: trainer.id })).status).toBe(200);
    expect((await trainer.client.get('/trainer/batches')).body.items.map((x: { id: string }) => x.id)).toContain(batchId);
    expect((await admin.client.send('patch', `/admin/batches/${batchId}`, { trainerId: null })).status).toBe(200);
    expect((await admin.client.post(`/admin/people/${other.id}/archive`, {})).status).toBe(400);
    expect((await admin.client.post(`/admin/people/${other.id}/archive`, { reasonCode: 'withdrew' })).status).toBe(200);
    expect((await admin.client.get(`/admin/people/${other.id}/history`)).body[0]).toMatchObject({ reasonCode: 'withdrew', note: '' });
    const code = { 'X-Step-Up-Code': await totp(ctx.prisma, admin.id, admin.secret) };
    expect((await admin.client.post(`/admin/people/${other.id}/erase`, { reasonCode: 'other', confirm: 'ERASE' }, code)).status).toBe(200);
  });
});
