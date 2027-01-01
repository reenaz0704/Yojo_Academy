import { APP_CONFIG } from '../src/config/config.module';
import { Client, linkToken, makeStaff, startApp, STAFF_PASSWORD, uniq, type StaffUser, type TestCtx } from './helpers';

/** Owner, 1 Jan 2027: no login code for anyone. Email and password open the console; nothing else is weaker. */
describe('Staff sign-in without an authenticator code', () => {
  let ctx: TestCtx, admin: StaffUser;
  beforeAll(async () => {
    ctx = await startApp();
    ctx.app.get(APP_CONFIG).STAFF_LOGIN_CODES = false;
    admin = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
  });
  afterAll(async () => ctx.app.close());

  const signIn = async (email: string, password: string) => {
    const c = await new Client(ctx.server).init();
    return { c, r: await c.post('/auth/staff/login', { email, password }) };
  };

  it('opens a full session with the right password only', async () => {
    const { c, r } = await signIn(admin.email, STAFF_PASSWORD);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ next: 'done', scope: 'full' });
    expect((await c.get('/admin/batches')).status).toBe(200);
    const bad = await signIn(admin.email, 'Wrong-Pass-123!');
    expect(bad.r.status).toBe(401);
    expect((await bad.c.get('/admin/batches')).status).toBe(401);
  });

  it('still locks after repeated wrong passwords and still refuses suspended staff', async () => {
    const t = await makeStaff(ctx, 'trainer', { capability: 'trainer' });
    for (let i = 0; i < 5; i++) await signIn(t.email, 'Wrong-Pass-123!');
    expect((await signIn(t.email, STAFF_PASSWORD)).r.status).toBe(423);
    const s = await makeStaff(ctx, 'trainer', { capability: 'trainer' });
    await ctx.prisma.user.update({ where: { id: s.id }, data: { status: 'suspended' } });
    expect((await signIn(s.email, STAFF_PASSWORD)).r.status).toBe(403);
  });

  it('an invited trainer does policies and profile only, then signs in with the password', async () => {
    const email = uniq('newtrainer', 'yojosolutions.com');
    expect((await admin.client.post('/admin/staff/invites', { email, role: 'trainer', capability: 'trainer' })).status).toBe(201);
    const c = await new Client(ctx.server).init();
    const token = linkToken(ctx.mail.lastTo(email, 'staff_invite')!.text, 'invite');
    const a = await c.post('/auth/invite/accept', { token, password: STAFF_PASSWORD });
    expect(a.body.onboarding.pending).toEqual(['policy', 'profile']);
    expect((await c.get('/admin/batches')).status).toBe(403);
    expect((await c.post('/auth/staff/policy', a.body.onboarding.policyVersions)).status).toBe(200);
    const p = await c.post('/auth/staff/profile', { displayName: 'New Trainer', speciality: 'SOC' });
    expect(p.body.onboarding.complete).toBe(true);
    expect((await signIn(email, STAFF_PASSWORD)).r.body).toMatchObject({ next: 'done', scope: 'full' });
  });

  it('someone who stopped at the authenticator step is activated at the next sign-in', async () => {
    const s = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    await ctx.prisma.user.update({ where: { id: s.id }, data: { status: 'invited' } });
    expect((await signIn(s.email, STAFF_PASSWORD)).r.body).toMatchObject({ next: 'done', scope: 'full' });
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: s.id } })).status).toBe('active');
  });

  it('password change and reset ask for no code, but still need the current password or the emailed link', async () => {
    const s = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    const next = 'Quiet-River-Lamp-58';
    expect((await s.client.post('/auth/password', { currentPassword: 'Wrong-Pass-123!', newPassword: next })).status).toBe(400);
    expect((await s.client.post('/auth/password', { currentPassword: STAFF_PASSWORD, newPassword: next })).status).toBe(204);
    const c = await new Client(ctx.server).init();
    expect((await c.post('/auth/password/forgot', { email: s.email })).status).toBe(202);
    for (let i = 0; i < 40 && !ctx.mail.lastTo(s.email, 'password_reset'); i++) await new Promise((r) => setTimeout(r, 50));
    const token = linkToken(ctx.mail.lastTo(s.email, 'password_reset')!.text, 'reset');
    expect((await c.post('/auth/password/reset', { token, newPassword: 'Green-Stone-Bridge-41' })).status).toBe(204);
    expect((await c.post('/auth/password/reset', { token, newPassword: 'Brown-Cloud-Window-77' })).status).toBe(410);
    expect((await signIn(s.email, 'Green-Stone-Bridge-41')).r.body.next).toBe('done');
  });
});
