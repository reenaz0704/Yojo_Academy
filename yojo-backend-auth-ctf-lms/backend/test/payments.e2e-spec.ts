import request from 'supertest';
import { OutboxService } from '../src/jobs/outbox.service';
import { PAYMENT_PROVIDER } from '../src/payments/provider.port';
import { PaymentsService } from '../src/payments/payments.service';
import type { TestGatewayProvider } from '../src/payments/test-gateway.provider';
import { Client, makeStaff, makeStudent, startApp, totp, type StaffUser, type TestCtx } from './helpers';

/**
 * Course purchases (spec chapter 13) end to end on the local test gateway: server pricing, one order per course,
 * idempotency, the browser callback granting nothing, signed webhooks (replays, forgeries, late and lost ones),
 * reconciliation, approval by an admin, batch assignment, refunds that revoke access, amount mismatch, the
 * two-admin override, receipts, the confirmation email and admin search. Every student sees only their own orders.
 */
describe('Course purchases and payments', () => {
  let ctx: TestCtx;
  let admin: StaffUser;
  let admin2: StaffUser;
  let gw: TestGatewayProvider;
  const started = new Date();
  const tag = Date.now().toString(36).toUpperCase().slice(-6);
  const PRICE = 249_900;
  const ids: Record<string, string> = {};
  const course: Record<string, { id: string; slug: string; code: string }> = {};
  const step = async (u: StaffUser) => ({ 'X-Step-Up-Code': await totp(ctx.prisma, u.id, u.secret) });
  const until = async <T>(fn: () => Promise<T | null | undefined | false>, ms = 4000): Promise<T> => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 40));
    }
  };
  const webhook = (raw: Buffer, headers: Record<string, string>) =>
    request(ctx.server)
      .post('/api/v1/payments/webhooks/test')
      .set(headers)
      .set('Content-Type', 'application/json')
      .send(raw.toString());
  /** Starts the payment for an order and makes the test gateway produce an outcome. */
  const pay = async (c: Client, orderId: string, outcome: string) => {
    const init = await c.post(`/payments/${orderId}/initiate`);
    expect(init.status).toBe(200);
    const url = new URL('http://x' + init.body.checkout.url);
    const providerOrderId = url.pathname.split('/').pop()!;
    const done = await request(ctx.server)
      .post(`/api/v1/payments/test-gateway/${providerOrderId}/complete`)
      .send({ t: url.searchParams.get('t'), outcome, method: 'upi' });
    expect(done.status).toBe(200);
    return { providerOrderId, back: new URL(done.body.redirect) };
  };
  // Signed-in clients kept per email, so later tests act as the same student.
  const clients = new Map<string, Client>();
  const clientFor = async (email: string) => clients.get(email);
  const newOrder = async (c: Client, which = 'a') =>
    (await c.post('/checkout/orders', { courseId: course[which].id, source: 'academy' })).body as {
      id: string;
      code: string;
    };

  beforeAll(async () => {
    ctx = await startApp();
    gw = ctx.app.get(PAYMENT_PROVIDER);
    admin = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    admin2 = await makeStaff(ctx, 'admin', { adminRole: 'platform' });
    for (const k of ['a', 'b']) {
      const code = `T-PAY${k.toUpperCase()}-${tag}`;
      const slug = `t-pay${k}-${tag.toLowerCase()}`;
      const r = await admin.client.post('/admin/courses', {
        code,
        slug,
        title: `Paid course ${k} ${tag}`,
        category: 'Defensive Security and SOC',
        access: 'paid',
        summary: 'A paid course.',
      });
      expect(r.status).toBe(201);
      expect((await admin.client.send('patch', `/admin/courses/${r.body.id}`, { pricePaise: PRICE })).status).toBe(200);
      const m = await admin.client.post(`/admin/courses/${r.body.id}/modules`, { title: 'M1' });
      await admin.client.post(`/admin/modules/${m.body.id}/lessons`, {
        title: 'L1',
        type: 'concept',
        body: 'paid content',
        status: 'published',
      });
      expect((await admin.client.post(`/admin/courses/${r.body.id}/status`, { status: 'published' })).status).toBe(200);
      course[k] = { id: r.body.id, slug, code };
    }
    const free = await admin.client.post('/admin/courses', {
      code: `T-PAYF-${tag}`,
      slug: `t-payf-${tag.toLowerCase()}`,
      title: `Free course ${tag}`,
      category: 'Cybersecurity Fundamentals',
      access: 'free',
    });
    const fm = await admin.client.post(`/admin/courses/${free.body.id}/modules`, { title: 'M1' });
    await admin.client.post(`/admin/modules/${fm.body.id}/lessons`, {
      title: 'L1',
      type: 'concept',
      body: 'free',
      status: 'published',
    });
    expect((await admin.client.post(`/admin/courses/${free.body.id}/status`, { status: 'published' })).status).toBe(
      200,
    );
    course.free = { id: free.body.id, slug: `t-payf-${tag.toLowerCase()}`, code: `T-PAYF-${tag}` };
    const b = await admin.client.post('/admin/batches', {
      code: `PB-${tag}`,
      name: 'Pay batch',
      courseId: course.a.id,
    });
    expect(b.status).toBe(201);
    ids.batch = b.body.id;
  });
  afterAll(async () => {
    // The shared test database has one admin per earlier run; their alert emails from this suite must not stay in
    // the outbox ahead of other suites, which relay the oldest events and look for their own.
    await ctx.prisma.outboxEvent.updateMany({
      where: { publishedAt: null, occurredAt: { gte: started } },
      data: { publishedAt: new Date() },
    });
    await ctx.app.close();
  });

  it('shows the server price and payment methods before sign-in; free courses are not for sale', async () => {
    const anon = await new Client(ctx.server).init();
    const cfg = await anon.get('/checkout/config');
    expect(cfg.body).toMatchObject({
      enabled: true,
      provider: 'test',
      testMode: true,
      currency: 'INR',
      approval: 'manual',
    });
    expect(cfg.body.methods.map((m: { id: string }) => m.id)).toEqual(['upi', 'card', 'netbanking', 'wallet']);
    const s = await anon.get(`/checkout/courses/${course.a.slug}`);
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({
      purchasable: true,
      quote: { listPricePaise: PRICE, discountPaise: 0, taxPaise: 0, totalPaise: PRICE },
    });
    expect(s.body.student).toBeUndefined();
    expect((await anon.get(`/checkout/courses/${course.free.slug}`)).body).toMatchObject({
      purchasable: false,
      blockedReason: 'FREE_COURSE',
    });
    expect((await anon.post('/checkout/orders', { courseId: course.a.id })).status).toBe(401);
    expect(JSON.stringify(cfg.body) + JSON.stringify(s.body)).not.toContain(process.env.PAYMENT_TEST_SECRET!);
  });

  it('never takes an amount from the browser; one open order per course; idempotent creation', async () => {
    const st = await makeStudent(ctx);
    ids.s1 = st.id;
    ids.s1email = st.email;
    clients.set(st.email, st.client);
    const c = st.client;
    expect((await c.post('/checkout/orders', { courseId: course.a.id, totalPaise: 100 })).status).toBe(400);
    expect((await c.post('/checkout/orders', { courseId: course.free.id })).body.code).toBe('COURSE_NOT_PURCHASABLE');
    const first = await c.post('/checkout/orders', { courseId: course.a.id }, { 'Idempotency-Key': `k-${tag}-1` });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      status: 'created',
      totalPaise: PRICE,
      access: { state: 'locked', pendingReason: 'payment' },
    });
    const replay = await c.post('/checkout/orders', { courseId: course.a.id }, { 'Idempotency-Key': `k-${tag}-1` });
    expect(replay.status).toBe(200);
    expect(replay.body.id).toBe(first.body.id);
    const again = await c.post('/checkout/orders', { courseId: course.a.id });
    expect(again.body.id).toBe(first.body.id); // reused, not a second order
    expect(await ctx.prisma.order.count({ where: { studentId: st.id } })).toBe(1);
    ids.o1 = first.body.id;
  });

  it('a valid browser callback alone grants nothing; a forged one is refused (AC-PAY-01)', async () => {
    const c = (await clientFor(ids.s1email))!;
    const { providerOrderId } = await pay(c, ids.o1, 'pending');
    ids.p1 = providerOrderId;
    const o = await c.get(`/checkout/orders/${ids.o1}`);
    expect(o.body).toMatchObject({ status: 'processing', approval: 'not_required' });
    // While the bank holds an authorised payment the student cannot start paying again.
    expect((await c.post(`/payments/${ids.o1}/initiate`)).body.code).toBe('PAYMENT_IN_PROGRESS');
    expect((await c.post('/checkout/orders', { courseId: course.a.id })).body.code).toBe('PAYMENT_IN_PROGRESS');
    const forged = await c.post(`/payments/${ids.o1}/callback`, {
      payment_id: 'tgw_pay_forgedforged',
      signature: 'a'.repeat(64),
    });
    expect(forged.status).toBe(400);
    expect(forged.body.code).toBe('CALLBACK_INVALID');
    expect(await ctx.prisma.entitlement.count({ where: { studentId: ids.s1 } })).toBe(0);
  });

  it('a signed webhook verifies the payment; it waits for approval; replays and forgeries change nothing', async () => {
    const c = (await clientFor(ids.s1email))!;
    // The bank captures the authorised payment (same gateway order, same payment).
    const r = await request(ctx.server)
      .post(`/api/v1/payments/test-gateway/${ids.p1}/complete`)
      .send({ t: gw.pageToken(ids.p1), outcome: 'success' });
    expect(r.status).toBe(200);
    const back = new URL(r.body.redirect);
    expect(back.origin + back.pathname).toBe('http://localhost:8000/checkout.html');
    const cb = await c.post(`/payments/${ids.o1}/callback`, {
      payment_id: back.searchParams.get('tgw_payment_id'),
      signature: back.searchParams.get('tgw_signature'),
    });
    expect(cb.status).toBe(200);
    expect(cb.body).toMatchObject({
      status: 'paid',
      approval: 'awaiting_approval',
      access: { state: 'locked', pendingReason: 'approval' },
      payment: { status: 'captured', method: 'upi' },
    });
    expect(cb.body.receiptNumber).toMatch(/^YJ-RCPT-\d+$/);
    expect(await ctx.prisma.payment.count({ where: { orderId: ids.o1 } })).toBe(1);

    const pay1 = await ctx.prisma.payment.findFirstOrThrow({ where: { orderId: ids.o1 } });
    const ev = gw.signedEvent(
      {
        type: 'payment.captured',
        providerOrderId: ids.p1,
        payment: {
          providerPaymentId: pay1.providerPaymentId,
          providerOrderId: ids.p1,
          status: 'captured',
          amountPaise: PRICE,
          currency: 'INR',
          method: 'upi',
        },
      },
      `evt-replay-${tag}`,
    );
    expect((await webhook(ev.raw, ev.headers)).body).toEqual({ received: true, duplicate: false });
    expect((await webhook(ev.raw, ev.headers)).body).toEqual({ received: true, duplicate: true });
    const bad = await webhook(ev.raw, {
      ...ev.headers,
      'x-yojo-test-signature': 'b'.repeat(64),
      'x-yojo-test-event-id': `evt-bad-${tag}`,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('WEBHOOK_SIGNATURE_INVALID');
    expect(
      await ctx.prisma.paymentEvent.count({ where: { signatureOk: false, type: 'signature_invalid' } }),
    ).toBeGreaterThan(0);
    expect(await ctx.prisma.payment.count({ where: { orderId: ids.o1 } })).toBe(1);
    expect(await ctx.prisma.entitlement.count({ where: { studentId: ids.s1 } })).toBe(0);
  });

  it('students see only their own orders and receipts', async () => {
    const other = await makeStudent(ctx);
    expect((await other.client.get(`/checkout/orders/${ids.o1}`)).status).toBe(404);
    expect((await other.client.get(`/student/purchases/${ids.o1}/receipt`)).status).toBe(404);
    expect((await other.client.post(`/payments/${ids.o1}/cancel`)).status).toBe(404);
    expect((await other.client.get('/student/purchases')).body.items).toEqual([]);
    expect((await other.client.get('/admin/finance/orders')).status).toBe(403);
    const mine = await (await clientFor(ids.s1email))!.get('/student/purchases');
    expect(mine.body.items.map((x: { id: string }) => x.id)).toEqual([ids.o1]);
    const rc = await (await clientFor(ids.s1email))!.get(`/student/purchases/${ids.o1}/receipt`);
    expect(rc.body).toMatchObject({
      order: expect.stringMatching(/^ORD-/),
      totalPaise: PRICE,
      kind: 'payment_receipt',
      testMode: true,
    });
  });

  it('the confirmation email goes through the outbox and its delivery is recorded', async () => {
    // The handler the worker runs for this outbox event (the shared test database has a long backlog of others).
    const ev = await ctx.prisma.outboxEvent.findFirstOrThrow({
      where: { type: 'payment.receipt.email', aggregateId: ids.o1 },
    });
    await ctx.app.get(OutboxService).handlers.get('payment.receipt.email')!(ev.payload);
    expect(ctx.mail.lastTo(ids.s1email, 'payment_receipt')?.subject).toContain('Payment received');
    expect((await (await clientFor(ids.s1email))!.get(`/checkout/orders/${ids.o1}`)).body.email).toBe('dev_mailbox');
  });

  it('approval by an admin grants this course only; a batch opens it; buying again is refused', async () => {
    const c = (await clientFor(ids.s1email))!;
    const ok = await admin.client.post(
      `/admin/finance/orders/${ids.o1}/approve`,
      { note: 'checked' },
      await step(admin),
    );
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      approval: 'approved',
      access: { state: 'locked', pendingReason: 'batch_assignment' },
    });
    expect((await admin.client.post(`/admin/finance/orders/${ids.o1}/approve`, {}, await step(admin))).body.code).toBe(
      'ALREADY_DECIDED',
    );
    const ents = await ctx.prisma.entitlement.findMany({ where: { studentId: ids.s1, revokedAt: null } });
    expect(ents.map((e) => [e.key, e.source])).toEqual([[`course:${course.a.code}`, 'payment']]);
    expect((await c.get(`/student/courses/${course.b.slug}`)).body.pendingReason).toBe('payment'); // not course B
    expect((await admin.client.post(`/admin/students/${ids.s1}/enrolments`, { batchId: ids.batch })).status).toBe(201);
    expect((await c.get(`/student/courses/${course.a.slug}`)).body.state).toBe('enrolled');
    const twice = await c.post('/checkout/orders', { courseId: course.a.id });
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe('ALREADY_HAS_ACCESS');
  });

  it('failure, retry on the same order, a lost webhook settled by reconciliation', async () => {
    const st = await makeStudent(ctx);
    ids.s2 = st.id;
    const o = await newOrder(st.client);
    await pay(st.client, o.id, 'fail');
    const failed = await st.client.get(`/checkout/orders/${o.id}`);
    expect(failed.body).toMatchObject({ status: 'failed', failureReason: 'The test bank declined this payment.' });
    const { back } = await pay(st.client, o.id, 'success_no_webhook');
    expect(back.searchParams.get('order')).toBe(o.id);
    expect((await st.client.get(`/checkout/orders/${o.id}`)).body.status).toBe('pending'); // no webhook yet
    const refreshed = await st.client.get(`/checkout/orders/${o.id}?refresh=1`);
    expect(refreshed.body).toMatchObject({ status: 'paid', approval: 'awaiting_approval' });
    expect(await ctx.prisma.order.count({ where: { studentId: st.id } })).toBe(1); // retried, not re-created
    expect(await ctx.prisma.payment.count({ where: { orderId: o.id } })).toBe(2); // one failed, one captured
    ids.o2 = o.id;
  });

  it('rejecting a verified payment refunds it in full and gives no access', async () => {
    const r = await admin.client.post(
      `/admin/finance/orders/${ids.o2}/reject`,
      { reason: 'Course is full this term' },
      await step(admin),
    );
    expect(r.status).toBe(200);
    const done = await until(async () => {
      const o = await ctx.prisma.order.findUniqueOrThrow({ where: { id: ids.o2 } });
      return o.status === 'refunded' ? o : null;
    });
    expect(done.approval).toBe('rejected');
    expect(await ctx.prisma.entitlement.count({ where: { studentId: ids.s2 } })).toBe(0);
    expect(await ctx.prisma.refund.count({ where: { orderId: ids.o2, status: 'processed' } })).toBe(1);
  });

  it('a full refund of an approved order revokes the course access (PAY-R08)', async () => {
    expect(
      (await admin.client.post(`/admin/finance/orders/${ids.o1}/refunds`, { reason: 'Student asked to leave' })).status,
    ).toBe(428);
    expect(
      (
        await admin.client.post(
          `/admin/finance/orders/${ids.o1}/refunds`,
          { reason: 'card 4111 1111 1111 1111' },
          await step(admin),
        )
      ).status,
    ).toBe(400);
    const r = await admin.client.post(
      `/admin/finance/orders/${ids.o1}/refunds`,
      { reason: 'Student asked to leave' },
      await step(admin),
    );
    expect(r.status).toBe(201);
    await until(
      async () => (await ctx.prisma.order.findUniqueOrThrow({ where: { id: ids.o1 } })).status === 'refunded',
    );
    expect(await ctx.prisma.entitlement.count({ where: { studentId: ids.s1, revokedAt: null } })).toBe(0);
    const c = (await clientFor(ids.s1email))!;
    expect((await c.get(`/student/courses/${course.a.slug}`)).body).toMatchObject({
      state: 'locked',
      pendingReason: 'payment',
    });
  });

  it('cancel keeps the order history and a new checkout makes a new order', async () => {
    const st = await makeStudent(ctx);
    const o = await newOrder(st.client);
    await pay(st.client, o.id, 'cancel');
    const x = await st.client.post(`/payments/${o.id}/cancel`);
    expect(x.body.status).toBe('cancelled');
    const n = await newOrder(st.client);
    expect(n.id).not.toBe(o.id);
  });

  it('an amount that does not match the order gives no access and alerts admins (AC-PAY-05)', async () => {
    const st = await makeStudent(ctx);
    const o = await newOrder(st.client);
    const init = await st.client.post(`/payments/${o.id}/initiate`);
    const providerOrderId = new URL('http://x' + init.body.checkout.url).pathname.split('/').pop()!;
    const ev = gw.signedEvent({
      type: 'payment.captured',
      providerOrderId,
      payment: {
        providerPaymentId: `tgw_pay_mis${tag}`,
        providerOrderId,
        status: 'captured',
        amountPaise: 100,
        currency: 'INR',
      },
    });
    expect((await webhook(ev.raw, ev.headers)).status).toBe(200);
    const now = await st.client.get(`/checkout/orders/${o.id}`);
    expect(now.body).toMatchObject({ status: 'processing', payment: { status: 'amount_mismatch' } });
    expect(
      await ctx.prisma.notification.count({ where: { userId: admin.id, dedupeKey: { startsWith: 'pay-mismatch:' } } }),
    ).toBeGreaterThan(0);
  });

  it('a manual override needs a reason and a second admin; then it waits for approval like any payment', async () => {
    const st = await makeStudent(ctx);
    const o = await newOrder(st.client, 'b');
    await st.client.post(`/payments/${o.id}/initiate`);
    const req = await admin.client.post(
      `/admin/finance/orders/${o.id}/override`,
      { reason: 'Bank statement shows the payment' },
      await step(admin),
    );
    expect(req.status).toBe(201);
    expect(req.body.resolved).toBe(false);
    expect(
      (
        await admin.client.post(
          `/admin/finance/overrides/${req.body.id}/decide`,
          { decision: 'confirm' },
          await step(admin),
        )
      ).body.code,
    ).toBe('SECOND_ADMIN_REQUIRED');
    const ok = await admin2.client.post(
      `/admin/finance/overrides/${req.body.id}/decide`,
      { decision: 'confirm', note: 'Evidence checked' },
      await step(admin2),
    );
    expect(ok.body.status).toBe('confirmed');
    const d = await admin.client.get(`/admin/finance/orders/${o.id}`);
    expect(d.body).toMatchObject({ status: 'paid', approval: 'awaiting_approval' });
    expect(d.body.payments[0]).toMatchObject({ source: 'override', status: 'captured' });
    expect(d.body.audit.map((a: { action: string }) => a.action)).toEqual(
      expect.arrayContaining(['payment.override.requested', 'payment.override.confirmed', 'payment.verified']),
    );
  });

  it('admins search and filter orders and see a summary', async () => {
    const o1 = await ctx.prisma.order.findUniqueOrThrow({ where: { id: ids.o1 } });
    const byCode = await admin.client.get(`/admin/finance/orders?q=${o1.code}`);
    expect(byCode.body.items.map((x: { id: string }) => x.id)).toEqual([ids.o1]);
    const byEmail = await admin.client.get(`/admin/finance/orders?q=${encodeURIComponent(ids.s1email)}`);
    expect(byEmail.body.total).toBe(1);
    const refunded = await admin.client.get('/admin/finance/orders?status=refunded&limit=100');
    expect(refunded.body.items.every((x: { status: string }) => x.status === 'refunded')).toBe(true);
    const sum = await admin.client.get('/admin/finance/summary');
    expect(sum.status).toBe(200);
    expect(sum.body.refundedPaise).toBeGreaterThanOrEqual(2 * PRICE);
  });

  it('jobs: stale orders are reconciled and unpaid ones expire', async () => {
    const st = await makeStudent(ctx);
    const o = await newOrder(st.client);
    await ctx.prisma.order.update({ where: { id: o.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await ctx.app.get(PaymentsService).expireStale()).toBeGreaterThanOrEqual(1);
    expect((await st.client.get(`/checkout/orders/${o.id}`)).body.status).toBe('expired');
  });
});
