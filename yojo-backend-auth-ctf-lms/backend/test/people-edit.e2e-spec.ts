import { APP_CONFIG } from '../src/config/config.module';
import { makeStaff, startApp, Client, type TestCtx } from './helpers';

// Student Management: add, edit (email, phone, college, plan), delete, restore and erase, all without a login code.
describe('admin edits and deletes students', () => {
  let ctx: TestCtx; let admin: Awaited<ReturnType<typeof makeStaff>>; let id: string; let inst: string;
  const n = Date.now(); const mail = (x: string) => `${x}.${n}@example.com`;
  const row = async (state = 'active') => (await admin.client.get(`/admin/people?role=student&state=${state}&id=${id}`)).body[0];
  const edit = (body: object, who = id) => admin.client.send('patch', '/admin/people/' + who, body);
  beforeAll(async () => {
    ctx = await startApp(); (ctx.app.get(APP_CONFIG) as { STAFF_LOGIN_CODES: boolean }).STAFF_LOGIN_CODES = false; // as on the live site
    admin = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    inst = (await admin.client.post('/admin/institutions', { name: 'Edit College ' + n, city: 'Vizag' })).body.id;
    const s = await admin.client.post('/admin/students', { email: mail('one'), name: 'Edit One', phone: '9800000001', institutionId: inst, reason: 'Sample student' });
    expect(s.status).toBe(201); id = s.body.id;
  });
  afterAll(async () => { await ctx.app.close(); });

  it('lists only the asked student and saves name, phone and city', async () => {
    expect((await edit({ name: 'Edit First', phone: '9800000002', city: 'Vizag' })).status).toBe(200);
    expect(await row()).toMatchObject({ id, name: 'Edit First', phone: '9800000002', city: 'Vizag', institutionId: inst });
  });
  it('clears phone, city and college', async () => {
    expect((await edit({ phone: null, city: null, institutionId: null })).status).toBe(200);
    expect(await row()).toMatchObject({ phone: null, city: null, institutionId: null, college: null, name: 'Edit First' });
  });
  it('changes the sign-in email, unlinks Google and refuses a used or wrong one', async () => {
    await ctx.prisma.authIdentity.create({ data: { userId: id, provider: 'google', subject: 'g-' + n } });
    await admin.client.post('/admin/students', { email: mail('two'), name: 'Edit Two', reason: 'Sample student' });
    expect((await edit({ email: mail('two').toUpperCase() })).body.code).toBe('EMAIL_TAKEN');
    expect((await edit({ email: 'not-an-email' })).status).toBe(400);
    expect(await ctx.prisma.authIdentity.count({ where: { userId: id } })).toBe(1);
    expect((await edit({ email: mail('New') })).status).toBe(200);
    expect((await row()).email).toBe(mail('new'));
    expect(await ctx.prisma.authIdentity.count({ where: { userId: id } })).toBe(0);
    const a = await ctx.prisma.auditLog.findFirst({ where: { action: 'student.edited', targetId: id }, orderBy: { at: 'desc' } });
    expect(a!.detail).toMatchObject({ previousEmail: mail('one'), newEmail: mail('new') });
  });
  it("does not change a trainer's sign-in email", async () => {
    const t = await makeStaff(ctx, 'trainer', { capability: 'trainer' });
    expect((await edit({ email: mail('tr') }, t.id)).status).toBe(400);
  });
  it('deletes, restores and erases', async () => {
    const b = (await admin.client.post('/admin/batches', { code: `ED-${n.toString(36)}`, name: 'Edit batch', status: 'active' })).body;
    expect((await admin.client.post(`/admin/students/${id}/enrolments`, { batchId: b.id })).status).toBe(201);
    const inBatch = async () => (await admin.client.get(`/admin/lms/batches/${b.id}/overview`)).body.students.length;
    expect(await inBatch()).toBe(1);
    expect((await admin.client.post(`/admin/people/${id}/archive`, { reasonCode: 'withdrew' })).status).toBe(200);
    expect(await row()).toBeUndefined(); expect((await row('archived')).id).toBe(id); expect(await inBatch()).toBe(0);
    expect((await admin.client.post(`/admin/people/${id}/restore`, { note: 'Came back' })).status).toBe(200);
    expect(await row()).toMatchObject({ name: 'Edit First', batches: [b.code] }); expect(await inBatch()).toBe(1);
    expect((await admin.client.post(`/admin/people/${id}/erase`, { reasonCode: 'duplicate' })).status).toBe(400);
    expect((await admin.client.post(`/admin/people/${id}/erase`, { reasonCode: 'duplicate', confirm: 'ERASE' })).status).toBe(200);
    expect((await ctx.prisma.user.findUnique({ where: { id } }))!.email).toContain('erased');
  });
  it('is closed to trainers and signed-out visitors', async () => {
    const t = await makeStaff(ctx, 'trainer', { capability: 'trainer' });
    expect((await t.client.send('patch', '/admin/people/' + id, { name: 'No' })).status).toBe(403);
    expect([401, 403]).toContain((await (await new Client(ctx.server).init()).send('patch', '/admin/people/' + id, { name: 'No' })).status);
  });
});
