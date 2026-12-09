import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, type Order, type PaymentStatus } from '@prisma/client';
import { NotificationsService } from '../academy/notifications.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors/app-error';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { liveEntitlement } from '../entitlements/entitlement.service';
import { DUAL_CONTROL_TTL_MS } from '../identity/constants';
import type { RequestMeta } from '../identity/types';
import { OutboxService } from '../jobs/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  PAYMENT_PROVIDER,
  ProviderUnavailable,
  type PaymentProvider,
  type ProviderPayment,
  type ProviderRefund,
} from './provider.port';

type Tx = Prisma.TransactionClient;
export type Via = 'webhook' | 'callback' | 'reconcile' | 'override';
export type Actor = RequestMeta & { userId: string };

/** Order states that count as "open or paid" (the partial unique index orders_one_open_per_course). */
export const OPEN_STATUSES = ['created', 'pending', 'processing', 'paid'] as const;
/** Order states a student may still pay (retry reuses the order instead of creating another one). */
export const PAYABLE_STATUSES = ['created', 'pending', 'failed'] as const;
/** Paid orders whose money is (at least partly) still held. */
export const HELD_STATUSES = ['paid', 'refund_pending', 'partially_refunded'] as const;
/** Payment states after which a gateway status can never move it backwards (spec PAY-R04: monotonic). */
const SETTLED: PaymentStatus[] = ['captured', 'amount_mismatch', 'refunded', 'partially_refunded'];
const STALE_MIN = 15;
const MAX_REFUND_ATTEMPTS = 3;

export const courseKey = (code: string) => `course:${code}`;
const short = (s: string | undefined | null, n = 200) => (s ? s.replace(/\s+/g, ' ').slice(0, n) : null);

interface AfterCommit {
  notify: {
    userIds: string[] | 'admins';
    kind: 'payment';
    title: string;
    body: string;
    link: string;
    dedupeKey: string;
    important?: boolean;
  }[];
  refunds: { orderId: string; reason: string }[];
}

/**
 * The payment state machine (spec 13.3 to 13.6). Every change to an order, a payment or a refund goes through here,
 * inside a transaction that locks the order row (SELECT … FOR UPDATE), so a webhook, the checkout callback and the
 * reconciliation job can arrive in any order, any number of times, and the result is the same.
 * A payment is verified only from the provider's own record (signed webhook or server-side fetch) with the amount,
 * currency and provider order matching the stored order. Access is a separate step: approval grants course:<code>.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments');

  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(PAYMENT_PROVIDER) readonly provider: PaymentProvider | null,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── verification ─────────────

  private async lock(tx: Tx, orderId: string): Promise<Order> {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  }

  /** Applies one payment as the provider reports it. Safe to call any number of times with the same data. */
  async applyPayment(orderId: string, p: ProviderPayment, via: Via, source: 'gateway' | 'override' = 'gateway') {
    const after: AfterCommit = { notify: [], refunds: [] };
    const result = await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, orderId);
      if (!order.providerOrderId || p.providerOrderId !== order.providerOrderId) return { changed: false, order };
      const existing = await tx.payment.findUnique({
        where: { provider_providerPaymentId: { provider: order.provider, providerPaymentId: p.providerPaymentId } },
      });
      let status: PaymentStatus =
        p.status === 'captured' || p.status === 'refunded' ? 'captured' : (p.status as PaymentStatus);
      if (status === 'captured' && (p.amountPaise !== order.totalPaise || p.currency !== order.currency))
        status = 'amount_mismatch';
      if (existing && (SETTLED.includes(existing.status) || existing.status === status))
        return { changed: false, order };
      if (existing?.status === 'failed' && status === 'authorized') return { changed: false, order };

      const verified = status === 'captured';
      const pay = existing
        ? await tx.payment.update({
            where: { id: existing.id },
            data: {
              status,
              method: p.method ?? existing.method,
              failureCode: short(p.errorCode, 60),
              failureReason: short(p.errorReason),
              verifiedAt: verified ? new Date() : existing.verifiedAt,
              source,
            },
          })
        : await tx.payment.create({
            data: {
              orderId: order.id,
              provider: order.provider,
              providerPaymentId: p.providerPaymentId,
              status,
              source,
              amountPaise: p.amountPaise,
              currency: p.currency,
              method: p.method ?? null,
              failureCode: short(p.errorCode, 60),
              failureReason: short(p.errorReason),
              verifiedAt: verified ? new Date() : null,
            },
          });
      const audit = (action: string, detail: Record<string, unknown>, outcome: 'success' | 'failed' = 'success') =>
        this.audit.record(
          {
            action,
            actorRole: 'system',
            targetType: 'order',
            targetId: order.id,
            outcome,
            detail: { order: order.code, payment: pay.code, providerPaymentId: p.providerPaymentId, via, ...detail },
          },
          tx,
        );

      if (status === 'amount_mismatch') {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'processing',
            failureCode: 'AMOUNT_MISMATCH',
            failureReason: 'The amount paid does not match this order.',
          },
        });
        await audit(
          'payment.amount_mismatch',
          { expected: order.totalPaise, got: p.amountPaise, currency: p.currency },
          'failed',
        );
        after.notify.push({
          userIds: 'admins',
          kind: 'payment',
          title: `Payment amount mismatch on ${order.code}`,
          body: `Expected ${order.totalPaise} paise ${order.currency}, the gateway reports ${p.amountPaise} ${p.currency}. No access was given. Refund or reconcile it.`,
          link: `#/admin/finance?order=${order.id}`,
          dedupeKey: `pay-mismatch:${pay.id}`,
          important: true,
        });
        return { changed: true, order };
      }

      if (status === 'captured') {
        // Another order for this course already holds a verified payment: this is a duplicate charge, refund it.
        const other = await tx.order.findFirst({
          where: {
            id: { not: order.id },
            studentId: order.studentId,
            courseId: order.courseId,
            status: { in: [...HELD_STATUSES] },
          },
          select: { code: true },
        });
        if (other || (HELD_STATUSES as readonly string[]).includes(order.status)) {
          await audit('payment.duplicate', { alreadyPaidBy: other?.code ?? order.code }, 'failed');
          if (!other) {
            // A second capture on the same order: keep the order as it is and refund the extra payment.
            after.refunds.push({ orderId: order.id, reason: `Duplicate payment ${pay.code} on ${order.code}` });
          } else {
            await tx.order.update({
              where: { id: order.id },
              data: { status: 'refund_pending', failureCode: 'DUPLICATE' },
            });
            after.refunds.push({
              orderId: order.id,
              reason: `Duplicate payment: course already paid by ${other.code}`,
            });
          }
          return { changed: true, order };
        }
        // An older open order for the same course (for example after a retry) is superseded by this one.
        await tx.order.updateMany({
          where: {
            id: { not: order.id },
            studentId: order.studentId,
            courseId: order.courseId,
            status: { in: ['created', 'pending', 'processing'] },
          },
          data: { status: 'cancelled', failureCode: 'SUPERSEDED' },
        });
        const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('receipt_number_seq') AS n`;
        const auto = this.cfg.PAYMENT_AUTO_APPROVE;
        const paid = await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'paid',
            paidAt: new Date(),
            failureCode: null,
            failureReason: null,
            receiptNumber: `YJ-RCPT-${n}`,
            approval: auto ? 'approved' : 'awaiting_approval',
            decidedAt: auto ? new Date() : null,
            decisionNote: auto ? 'Approved automatically (PAYMENT_AUTO_APPROVE)' : null,
          },
        });
        await audit('payment.verified', { amountPaise: p.amountPaise, currency: p.currency, source });
        if (auto) await this.grantAccess(tx, paid, null, after);
        else
          after.notify.push({
            userIds: 'admins',
            kind: 'payment',
            title: `Payment to approve: ${order.code}`,
            body: `${order.courseTitle}: a verified payment is waiting for approval. Approving gives course access; batch assignment stays with you.`,
            link: `#/admin/finance?order=${order.id}`,
            dedupeKey: `pay-approve:${order.id}`,
            // Routine work for admins: in the bell only. Exceptions (mismatch, failed refund) also email.
            important: false,
          });
        await this.outbox.add(tx, {
          aggregate: 'order',
          aggregateId: order.id,
          type: 'payment.receipt.email',
          payload: { orderId: order.id },
        });
        after.notify.push({
          userIds: [order.studentId],
          kind: 'payment',
          title: `Payment received for ${order.courseTitle}`,
          body: auto
            ? `Order ${order.code} is paid. Your course access is active; an admin adds you to a batch.`
            : `Order ${order.code} is paid and verified. An admin approves your access and adds you to a batch.`,
          link: `#/courses/purchases`,
          dedupeKey: `pay-paid:${order.id}`,
          important: true,
        });
        return { changed: true, order: paid };
      }

      if (status === 'authorized') {
        if (
          (PAYABLE_STATUSES as readonly string[]).includes(order.status) ||
          order.status === 'cancelled' ||
          order.status === 'expired'
        ) {
          const busy = await tx.order.count({
            where: {
              id: { not: order.id },
              studentId: order.studentId,
              courseId: order.courseId,
              status: { in: [...OPEN_STATUSES] },
            },
          });
          if (!busy) await tx.order.update({ where: { id: order.id }, data: { status: 'processing' } });
        }
        await audit('payment.authorized', {});
        return { changed: true, order };
      }

      if (status === 'failed') {
        const live = await tx.payment.count({
          where: { orderId: order.id, status: { in: ['authorized', 'captured'] } },
        });
        if (!live && ['created', 'pending', 'processing'].includes(order.status))
          await tx.order.update({
            where: { id: order.id },
            data: {
              status: 'failed',
              failureCode: short(p.errorCode, 60) ?? 'PAYMENT_FAILED',
              failureReason: short(p.errorReason) ?? 'The payment did not go through.',
            },
          });
        await audit('payment.failed', { code: p.errorCode ?? null }, 'failed');
        return { changed: true, order };
      }
      return { changed: true, order };
    });
    await this.afterCommit(after);
    return result;
  }

  /** Inside the payment or approval transaction: course:<code> for this one course (never plan:paid). */
  private async grantAccess(tx: Tx, order: Order, actor: Actor | null, after: AfterCommit) {
    const key = courseKey(order.courseCode);
    let ent = await tx.entitlement.findFirst({ where: { studentId: order.studentId, key, ...liveEntitlement() } });
    if (!ent)
      ent = await tx.entitlement.create({
        data: {
          studentId: order.studentId,
          key,
          source: 'payment',
          grantedById: actor?.userId ?? null,
          reason: `Paid order ${order.code}`,
        },
      });
    await tx.order.update({ where: { id: order.id }, data: { entitlementId: ent.id } });
    await this.audit.record(
      {
        action: 'entitlement.granted',
        actorId: actor?.userId ?? null,
        actorRole: actor ? 'admin' : 'system',
        adminRole: actor ? 'platform' : null,
        targetType: 'user',
        targetId: order.studentId,
        detail: { entitlementId: ent.id, key, source: 'payment', order: order.code },
        ip: actor?.ip,
        requestId: actor?.requestId,
      },
      tx,
    );
    const enrolled = await tx.enrolment.count({
      where: {
        studentId: order.studentId,
        status: 'active',
        batch: { courseId: order.courseId, status: { in: ['planned', 'active'] } },
      },
    });
    after.notify.push({
      userIds: [order.studentId],
      kind: 'payment',
      title: enrolled ? `${order.courseTitle} is open` : `Access approved for ${order.courseTitle}`,
      body: enrolled
        ? 'Your payment is approved and you are in a batch for this course. Every lesson is open now.'
        : 'Your payment is approved. The course opens when an admin adds you to a batch that runs it.',
      link: `#/courses`,
      dedupeKey: `pay-access:${order.id}`,
      important: true,
    });
    if (!enrolled)
      after.notify.push({
        userIds: 'admins',
        kind: 'payment',
        title: `Assign a batch: ${order.courseTitle}`,
        body: `Order ${order.code} is paid and approved. Add the student to a batch that runs this course.`,
        link: `#/admin/finance?order=${order.id}`,
        dedupeKey: `pay-batch:${order.id}`,
      });
  }

  /** Server-to-server check with the provider; applies every payment it reports for the order. */
  async reconcile(orderId: string, via: Via = 'reconcile') {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!order.providerOrderId) return order;
    const provider = this.providerFor(order.provider);
    let list: ProviderPayment[];
    try {
      list = await provider.fetchOrderPayments(order.providerOrderId);
    } catch (e) {
      if (e instanceof ProviderUnavailable) throw this.unavailable();
      throw e;
    }
    // Captured first, so a later "failed" attempt on the same order cannot hide the successful one.
    const rank = (s: string) => (s === 'captured' || s === 'refunded' ? 0 : s === 'authorized' ? 1 : 2);
    for (const p of [...list].sort((a, b) => rank(a.status) - rank(b.status)))
      await this.applyPayment(order.id, p, via);
    return this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  }

  providerFor(name: string): PaymentProvider {
    if (!this.provider || this.provider.name !== name)
      throw Errors.unavailable(
        'PAYMENT_PROVIDER_UNAVAILABLE',
        'The payment provider for this order is not configured on this server.',
      );
    return this.provider;
  }
  unavailable = () =>
    Errors.unavailable(
      'PAYMENT_PROVIDER_UNAVAILABLE',
      'The payment provider is not answering right now. Nothing was charged by this step; try again in a minute.',
    );

  // ───────────── approval (spec 13.3.1, OD-12 default: manual) ─────────────

  async approve(orderId: string, actor: Actor, note?: string) {
    const after: AfterCommit = { notify: [], refunds: [] };
    const out = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      if (o.studentId === actor.userId)
        throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'You cannot approve your own purchase.');
      if (o.approval === 'approved' || o.approval === 'rejected')
        throw Errors.conflict('ALREADY_DECIDED', 'This payment was already decided.');
      if (o.status !== 'paid' || o.approval !== 'awaiting_approval')
        throw Errors.conflict('PAYMENT_NOT_VERIFIED', 'This payment is not verified yet, so it cannot be approved.');
      const done = await tx.order.update({
        where: { id: o.id },
        data: { approval: 'approved', decidedAt: new Date(), decidedById: actor.userId, decisionNote: note ?? null },
      });
      await this.audit.record(
        {
          action: 'payment.approved',
          actorId: actor.userId,
          actorRole: 'admin',
          adminRole: 'platform',
          targetType: 'order',
          targetId: o.id,
          reason: note,
          detail: { order: o.code },
          ip: actor.ip,
          requestId: actor.requestId,
        },
        tx,
      );
      await this.grantAccess(tx, done, actor, after);
      return done;
    });
    await this.afterCommit(after);
    return out;
  }

  /** Reject a verified payment: the student is told the reason and a full refund starts automatically (PAY-R07). */
  async reject(orderId: string, reason: string, actor: Actor) {
    await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      if (o.approval !== 'awaiting_approval')
        throw Errors.conflict('ALREADY_DECIDED', 'Only a payment waiting for approval can be rejected.');
      await tx.order.update({
        where: { id: o.id },
        data: { approval: 'rejected', decidedAt: new Date(), decidedById: actor.userId, decisionNote: reason },
      });
      await this.audit.record(
        {
          action: 'payment.rejected',
          actorId: actor.userId,
          actorRole: 'admin',
          adminRole: 'platform',
          targetType: 'order',
          targetId: o.id,
          reason,
          detail: { order: o.code },
          ip: actor.ip,
          requestId: actor.requestId,
        },
        tx,
      );
    });
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await this.notifications.notify(order.studentId, {
      kind: 'payment',
      title: `Payment for ${order.courseTitle} was not approved`,
      body: `Reason: ${reason}. A full refund has been started to your original payment method.`,
      link: '#/courses/purchases',
      dedupeKey: `pay-reject:${order.id}`,
      important: true,
    });
    return this.refund(orderId, null, `Rejected: ${reason}`, actor);
  }

  // ───────────── refunds (PAY-R07, R08) ─────────────

  async refund(orderId: string, amountPaise: number | null, reason: string, actor: Actor | null) {
    const prep = await this.prisma.$transaction(async (tx) => {
      const o = await this.lock(tx, orderId);
      const pay = await tx.payment.findFirst({
        where: { orderId: o.id, status: { in: ['captured', 'partially_refunded', 'amount_mismatch'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (!pay) throw Errors.conflict('NOTHING_TO_REFUND', 'This order has no captured payment to refund.');
      const open = await tx.refund.aggregate({
        where: { paymentId: pay.id, status: 'pending' },
        _sum: { amountPaise: true },
      });
      const refundable = pay.amountPaise - pay.refundedPaise - (open._sum.amountPaise ?? 0);
      const amount = amountPaise ?? refundable;
      if (refundable <= 0)
        throw Errors.conflict(
          'NOTHING_TO_REFUND',
          'Everything paid on this order is already refunded or being refunded.',
        );
      if (!Number.isInteger(amount) || amount <= 0 || amount > refundable)
        throw Errors.validation(`The refund must be between 1 and ${refundable} paise.`, 'amountPaise');
      const r = await tx.refund.create({
        data: {
          orderId: o.id,
          paymentId: pay.id,
          provider: o.provider,
          amountPaise: amount,
          reason,
          requestedById: actor?.userId ?? null,
        },
      });
      if (o.status !== 'refunded') await tx.order.update({ where: { id: o.id }, data: { status: 'refund_pending' } });
      await this.audit.record(
        {
          action: 'payment.refund.requested',
          actorId: actor?.userId ?? null,
          actorRole: actor ? 'admin' : 'system',
          adminRole: actor ? 'platform' : null,
          targetType: 'order',
          targetId: o.id,
          reason,
          detail: { order: o.code, refund: r.code, amountPaise: amount, payment: pay.code },
          ip: actor?.ip,
          requestId: actor?.requestId,
        },
        tx,
      );
      return { r, pay, order: o };
    });
    await this.sendRefund(prep.r.id);
    return this.prisma.refund.findUniqueOrThrow({ where: { id: prep.r.id } });
  }

  /** Calls the provider for one refund row; on failure marks it failed (the job retries it up to 3 times). */
  async sendRefund(refundId: string) {
    const r = await this.prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: { payment: true, order: true },
    });
    if (r.providerRefundId || r.status === 'processed') return;
    try {
      const res = await this.providerFor(r.provider).refund({
        providerPaymentId: r.payment.providerPaymentId,
        amountPaise: r.amountPaise,
        receipt: `${r.code}|${r.order.providerOrderId ?? ''}`,
      });
      await this.prisma.refund.update({
        where: { id: r.id },
        data: {
          providerRefundId: res.providerRefundId,
          status: 'pending',
          attempts: { increment: 1 },
          failureReason: null,
        },
      });
      if (res.status !== 'pending') await this.applyRefund(res);
    } catch (e) {
      const failed = await this.prisma.refund.update({
        where: { id: r.id },
        data: { status: 'failed', attempts: { increment: 1 }, failureReason: short((e as Error).message) },
      });
      this.log.warn(`refund ${r.code} failed (attempt ${failed.attempts})`);
      if (failed.attempts >= MAX_REFUND_ATTEMPTS)
        await this.notifyAdmins({
          title: `Refund ${r.code} failed`,
          body: `${r.order.code}: the provider refused the refund ${failed.attempts} times (${failed.failureReason ?? 'no reason given'}). Refund it from the provider dashboard, then reconcile.`,
          link: `#/admin/finance?order=${r.orderId}`,
          dedupeKey: `refund-failed:${r.id}`,
        });
    }
  }

  /** A refund status from the provider (webhook or API answer). Full refunds revoke the course access (PAY-R08). */
  async applyRefund(rf: ProviderRefund) {
    const provider = this.provider?.name ?? '';
    let row = await this.prisma.refund.findUnique({
      where: { provider_providerRefundId: { provider, providerRefundId: rf.providerRefundId } },
    });
    if (!row) {
      // A refund started in the provider dashboard: record it against the payment it belongs to.
      const pay = await this.prisma.payment.findUnique({
        where: { provider_providerPaymentId: { provider, providerPaymentId: rf.providerPaymentId } },
      });
      if (!pay) return { changed: false };
      row = await this.prisma.refund.create({
        data: {
          orderId: pay.orderId,
          paymentId: pay.id,
          provider,
          providerRefundId: rf.providerRefundId,
          amountPaise: rf.amountPaise,
          reason: 'Refunded at the provider',
        },
      });
    }
    const refundRow = row;
    const after: AfterCommit = { notify: [], refunds: [] };
    const res = await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, refundRow.orderId);
      const r = await tx.refund.findUniqueOrThrow({ where: { id: refundRow.id } });
      if (r.status === 'processed' || rf.status === 'pending') return { changed: false };
      if (rf.status === 'failed') {
        await tx.refund.update({
          where: { id: r.id },
          data: { status: 'failed', failureReason: 'The provider could not complete the refund.' },
        });
        return { changed: true };
      }
      await tx.refund.update({
        where: { id: r.id },
        data: { status: 'processed', processedAt: new Date(), failureReason: null },
      });
      const pay = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
      const refunded = Math.min(pay.amountPaise, pay.refundedPaise + r.amountPaise);
      const full = refunded >= pay.amountPaise;
      await tx.payment.update({
        where: { id: pay.id },
        data: { refundedPaise: refunded, status: full ? 'refunded' : 'partially_refunded' },
      });
      const stillPending = await tx.refund.count({
        where: { orderId: order.id, status: 'pending', id: { not: r.id } },
      });
      // A duplicate payment refunded on an order that keeps another verified payment stays paid.
      const keeps = await tx.payment.count({ where: { orderId: order.id, id: { not: pay.id }, status: 'captured' } });
      const next = keeps
        ? order.status === 'refund_pending'
          ? 'paid'
          : order.status
        : full
          ? 'refunded'
          : stillPending
            ? 'refund_pending'
            : 'partially_refunded';
      await tx.order.update({ where: { id: order.id }, data: { status: next } });
      if (next === 'refunded' && order.entitlementId) {
        await tx.entitlement.updateMany({
          where: { id: order.entitlementId, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: `Full refund ${r.code} of ${order.code}` },
        });
        await this.audit.record(
          {
            action: 'entitlement.revoked',
            actorRole: 'system',
            targetType: 'user',
            targetId: order.studentId,
            reason: `Full refund ${r.code}`,
            detail: { entitlementId: order.entitlementId, key: courseKey(order.courseCode), order: order.code },
          },
          tx,
        );
      }
      await this.audit.record(
        {
          action: 'payment.refund.processed',
          actorRole: 'system',
          targetType: 'order',
          targetId: order.id,
          detail: { order: order.code, refund: r.code, amountPaise: r.amountPaise, full },
        },
        tx,
      );
      after.notify.push({
        userIds: [order.studentId],
        kind: 'payment',
        title: `Refund processed for ${order.courseTitle}`,
        body: `Rs ${(r.amountPaise / 100).toFixed(2)} was refunded to your original payment method (${r.code}). Banks can take 5 to 7 working days to show it.${next === 'refunded' && order.entitlementId ? ' Access to the course has ended; your progress is kept.' : ''}`,
        link: '#/courses/purchases',
        dedupeKey: `refund-done:${r.id}`,
        important: true,
      });
      return { changed: true };
    });
    await this.afterCommit(after);
    return res;
  }

  // ───────────── manual override (spec 13.4: reason + second admin) ─────────────

  async requestOverride(orderId: string, reason: string, providerPaymentId: string | undefined, actor: Actor) {
    let order = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!order.providerOrderId)
      throw Errors.conflict(
        'NO_PROVIDER_ORDER',
        'This order never reached the payment provider, so there is no payment to confirm.',
      );
    // Reconciliation first: if the provider confirms the payment itself, no override is needed.
    try {
      order = await this.reconcile(order.id, 'reconcile');
    } catch {
      /* provider down: the override is exactly for this case */
    }
    if ((HELD_STATUSES as readonly string[]).includes(order.status))
      return {
        resolved: true as const,
        message: 'The provider confirmed this payment during reconciliation; no override was needed.',
      };
    const open = await this.prisma.dualControlAction.findFirst({
      where: {
        kind: 'payment_override',
        targetId: order.id,
        status: 'awaiting_second_admin',
        expiresAt: { gt: new Date() },
      },
    });
    if (open)
      throw Errors.conflict('ALREADY_REQUESTED', `An override for this order is already waiting (${open.code}).`);
    const dc = await this.prisma.$transaction(async (tx) => {
      const row = await tx.dualControlAction.create({
        data: {
          kind: 'payment_override',
          targetType: 'order',
          targetId: order.id,
          payload: {
            order: order.code,
            providerPaymentId: providerPaymentId ?? null,
            amountPaise: order.totalPaise,
            currency: order.currency,
          },
          requestedById: actor.userId,
          reason,
          expiresAt: new Date(Date.now() + DUAL_CONTROL_TTL_MS),
        },
      });
      await this.audit.record(
        {
          action: 'payment.override.requested',
          actorId: actor.userId,
          actorRole: 'admin',
          adminRole: 'platform',
          targetType: 'order',
          targetId: order.id,
          reason,
          detail: { order: order.code, dualControl: row.code, providerPaymentId: providerPaymentId ?? null },
          ip: actor.ip,
          requestId: actor.requestId,
        },
        tx,
      );
      return row;
    });
    await this.notifyAdmins({
      title: `Second admin needed: override ${order.code}`,
      body: `A payment override for ${order.courseTitle} waits for a second admin (${dc.code}).`,
      link: `#/admin/finance?order=${order.id}`,
      dedupeKey: `pay-override:${dc.id}`,
      exclude: actor.userId,
      important: false,
    });
    return { resolved: false as const, id: dc.id, code: dc.code, expiresAt: dc.expiresAt };
  }

  async decideOverride(id: string, decision: 'confirm' | 'reject', note: string | undefined, actor: Actor) {
    const dc = await this.prisma.dualControlAction.findUnique({ where: { id } });
    if (!dc || dc.kind !== 'payment_override') throw Errors.notFound('Request not found.');
    if (dc.status !== 'awaiting_second_admin')
      throw Errors.conflict('ALREADY_DECIDED', 'This request was already decided.');
    if (dc.expiresAt.getTime() < Date.now()) {
      await this.prisma.dualControlAction.update({ where: { id }, data: { status: 'expired' } });
      throw new AppError(410, 'DUAL_CONTROL_EXPIRED', 'This request expired. Start a new one.');
    }
    if (dc.requestedById === actor.userId)
      throw new AppError(403, 'SECOND_ADMIN_REQUIRED', 'A different admin must confirm this request.');
    const updated = await this.prisma.dualControlAction.updateMany({
      where: { id, status: 'awaiting_second_admin' },
      data: {
        status: decision === 'confirm' ? 'confirmed' : 'rejected',
        secondAdminId: actor.userId,
        decisionNote: note,
        decidedAt: new Date(),
      },
    });
    if (updated.count !== 1) throw Errors.conflict('ALREADY_DECIDED', 'This request was already decided.');
    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: dc.targetId } });
    await this.audit.record({
      action: `payment.override.${decision === 'confirm' ? 'confirmed' : 'rejected'}`,
      actorId: actor.userId,
      actorRole: 'admin',
      adminRole: 'platform',
      targetType: 'order',
      targetId: order.id,
      reason: note,
      detail: { order: order.code, dualControl: dc.code, requestedBy: dc.requestedById },
      ip: actor.ip,
      requestId: actor.requestId,
    });
    if (decision === 'confirm') {
      const payload = dc.payload as { providerPaymentId?: string | null };
      await this.applyPayment(
        order.id,
        {
          providerPaymentId: payload.providerPaymentId || `override_${dc.code}`,
          providerOrderId: order.providerOrderId!,
          status: 'captured',
          amountPaise: order.totalPaise,
          currency: order.currency,
        },
        'override',
        'override',
      );
    }
    return { id: dc.id, code: dc.code, status: decision === 'confirm' ? 'confirmed' : 'rejected' };
  }

  // ───────────── jobs (worker) ─────────────

  /** Every 10 min: orders waiting on the provider for 15+ minutes are checked server-to-server (AC-PAY-08). */
  async reconcileStale(): Promise<number> {
    if (!this.provider) return 0;
    const rows = await this.prisma.order.findMany({
      where: {
        provider: this.provider.name,
        providerOrderId: { not: null },
        status: { in: ['pending', 'processing', 'failed'] },
        updatedAt: { lt: new Date(Date.now() - STALE_MIN * 60_000) },
        createdAt: { gt: new Date(Date.now() - 7 * 86_400_000) },
      },
      select: { id: true },
      take: 100,
    });
    let n = 0;
    for (const r of rows)
      try {
        await this.reconcile(r.id);
        n++;
      } catch {
        /* provider down: try again next run */
      }
    const failed = await this.prisma.refund.findMany({
      where: { status: 'failed', providerRefundId: null, attempts: { lt: MAX_REFUND_ATTEMPTS } },
      select: { id: true },
    });
    for (const f of failed) await this.sendRefund(f.id);
    return n;
  }

  /** Hourly: unpaid orders past their expiry (24 h) become expired, after one last check with the provider. */
  async expireStale(): Promise<number> {
    const rows = await this.prisma.order.findMany({
      where: { status: { in: ['created', 'pending', 'failed'] }, expiresAt: { lt: new Date() } },
      select: { id: true, providerOrderId: true },
      take: 200,
    });
    let n = 0;
    for (const r of rows) {
      if (r.providerOrderId)
        try {
          await this.reconcile(r.id);
        } catch {
          continue; // cannot ask the provider: leave it for the next run rather than expire a possibly paid order
        }
      const x = await this.prisma.order.updateMany({
        where: { id: r.id, status: { in: ['created', 'pending', 'failed'] } },
        data: { status: 'expired' },
      });
      n += x.count;
    }
    return n;
  }

  // ───────────── helpers ─────────────

  private async adminIds(exclude?: string) {
    const rows = await this.prisma.user.findMany({
      where: { role: 'admin', status: 'active', id: exclude ? { not: exclude } : undefined },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** Bell notification to every active admin; important (also emailed) unless it is routine work. */
  async notifyAdmins(n: {
    title: string;
    body: string;
    link: string;
    dedupeKey: string;
    exclude?: string;
    important?: boolean;
  }) {
    await this.notifications.notify(await this.adminIds(n.exclude), {
      kind: 'payment',
      title: n.title,
      body: n.body,
      link: n.link,
      dedupeKey: n.dedupeKey,
      important: n.important ?? true,
    });
  }

  private async afterCommit(a: AfterCommit) {
    for (const n of a.notify)
      try {
        await this.notifications.notify(n.userIds === 'admins' ? await this.adminIds() : n.userIds, {
          kind: n.kind,
          title: n.title,
          body: n.body,
          link: n.link,
          dedupeKey: n.dedupeKey,
          important: n.important,
        });
      } catch (e) {
        this.log.warn(`notification failed: ${(e as Error).message}`);
      }
    for (const r of a.refunds)
      try {
        await this.refund(r.orderId, null, r.reason, null);
      } catch (e) {
        this.log.error(`automatic refund for ${r.orderId} failed: ${(e as Error).message}`);
      }
  }
}
