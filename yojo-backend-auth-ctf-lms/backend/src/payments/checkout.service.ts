import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type Course, type Order, type Payment } from '@prisma/client';
import { CoursesService } from '../academy/courses.service';
import { AuditService } from '../audit/audit.service';
import { AppError, Errors } from '../common/errors/app-error';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { EntitlementService } from '../entitlements/entitlement.service';
import type { RequestMeta } from '../identity/types';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { PAYABLE_STATUSES, PaymentsService, courseKey } from './payments.service';
import { quote, type Quote } from './pricing';
import { PAYMENT_PROVIDER, ProviderUnavailable, type PaymentProvider } from './provider.port';

type Student = RequestMeta & { userId: string };
const METHOD_LABEL: Record<string, string> = {
  upi: 'UPI',
  card: 'Debit and credit cards',
  netbanking: 'Net banking',
  wallet: 'Wallets',
  emi: 'EMI',
  paylater: 'Pay later',
};

/**
 * Student checkout (one flow for the Academy and the public site). The browser sends a course ID and optionally a
 * promo code; the price, discount, tax and total come from server records only, and the order belongs to the
 * signed-in student (identity from the session, never from the request body).
 */
@Injectable()
export class CheckoutService {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider | null,
    private readonly prisma: PrismaService,
    private readonly courses: CoursesService,
    private readonly entitlements: EntitlementService,
    private readonly settings: SettingsService,
    private readonly payments: PaymentsService,
    private readonly audit: AuditService,
  ) {}

  async config() {
    const methods = this.provider ? await this.provider.methods() : [];
    return {
      enabled: !!this.provider,
      provider: this.provider?.name ?? null,
      testMode: this.provider?.testMode ?? false,
      currency: 'INR',
      methods: methods.map((m) => ({ id: m, label: METHOD_LABEL[m] ?? m })),
      approval: this.cfg.PAYMENT_AUTO_APPROVE ? 'automatic' : 'manual',
      supportEmail: this.cfg.PAYMENT_SUPPORT_EMAIL ?? null,
    };
  }

  private async rules() {
    const [promos, billing] = await Promise.all([this.settings.get('promos'), this.settings.get('billing')]);
    return { promos: promos.value.codes, tax: billing.value };
  }

  private purchasable(c: Pick<Course, 'status' | 'access' | 'pricePaise'>) {
    if (c.status !== 'published') return 'NOT_PUBLISHED';
    if (c.access !== 'paid') return 'FREE_COURSE';
    if (!c.pricePaise) return 'PRICE_ON_REQUEST';
    return null;
  }

  private async price(course: Course, promoCode?: string | null): Promise<Quote> {
    const { promos, tax } = await this.rules();
    const q = quote(course.pricePaise!, promos, tax, promoCode);
    if ('error' in q)
      throw q.error === 'PROMO_INVALID'
        ? Errors.validation('This promo code is not valid.', 'promoCode')
        : Errors.validation('This amount is below the smallest payment the gateway accepts.', 'promoCode');
    return q;
  }

  /** Public course summary for the checkout page; with a student session also their details and current state. */
  async summary(slug: string, userId?: string) {
    const c = await this.prisma.course.findFirst({
      where: { slug, status: 'published' },
      include: {
        batches: {
          where: { status: { in: ['planned', 'active'] } },
          select: { trainer: { select: { displayName: true } } },
          take: 1,
        },
      },
    });
    if (!c) throw Errors.notFound('This course is not available.');
    const blocked = this.purchasable(c);
    const course = {
      id: c.id,
      code: c.code,
      slug: c.slug,
      title: c.title,
      summary: c.summary,
      category: c.category,
      level: c.level,
      duration: c.duration,
      format: c.format,
      access: c.access,
      imageUrl: c.imageUrl,
      certificate: c.certificate,
      trainer: c.batches[0]?.trainer?.displayName ?? null,
      pricePaise: c.access === 'paid' ? c.pricePaise : 0,
    };
    const out: Record<string, unknown> = {
      course,
      purchasable: !blocked,
      blockedReason: blocked,
      quote: blocked ? null : await this.price(c),
      checkout: await this.config(),
    };
    if (userId) {
      const u = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true, phone: true, displayName: true, studentProfile: { select: { name: true } } },
      });
      out.student = { name: u.studentProfile?.name ?? u.displayName ?? '', email: u.email, phone: u.phone ?? null };
      out.access = await this.courses.accessFor(userId, c);
      const order = await this.prisma.order.findFirst({
        where: { studentId: userId, courseId: c.id, status: { notIn: ['cancelled', 'expired'] } },
        orderBy: { createdAt: 'desc' },
        include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      out.order = order ? await this.view(order, c) : null;
    }
    return out;
  }

  async quote(userId: string, courseId: string, promoCode?: string) {
    const c = await this.courseOrThrow(courseId);
    return this.price(c, promoCode);
  }

  private async courseOrThrow(courseId: string) {
    const c = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!c || c.status !== 'published') throw Errors.notFound('This course is not available.');
    const blocked = this.purchasable(c);
    if (blocked)
      throw Errors.conflict(
        'COURSE_NOT_PURCHASABLE',
        blocked === 'FREE_COURSE'
          ? 'This is a free course: it does not need a purchase.'
          : blocked === 'PRICE_ON_REQUEST'
            ? 'This course has no published price yet. Talk to a counsellor to enrol.'
            : 'This course is not available.',
      );
    return c;
  }

  /** Creates the order, or returns the student's open order for the same course and price (no duplicates). */
  async createOrder(s: Student, dto: { courseId: string; promoCode?: string; source?: string }, idemKey?: string) {
    if (!this.provider)
      throw Errors.unavailable(
        'PAYMENTS_DISABLED',
        'Online payment is not switched on yet. Talk to a counsellor to enrol.',
      );
    const c = await this.courseOrThrow(dto.courseId);
    if (idemKey) {
      const same = await this.prisma.order.findUnique({
        where: { studentId_idempotencyKey: { studentId: s.userId, idempotencyKey: idemKey } },
        include: { payments: true },
      });
      if (same) {
        if (same.courseId !== c.id)
          throw Errors.conflict('IDEMPOTENCY_KEY_REUSED', 'This request key was already used for another course.');
        return { duplicate: true, order: await this.view(same, c) };
      }
    }
    // Owner, 13 Nov: paid-plan students buy each course too, so only this course's own pass means "already bought".
    if (await this.entitlements.has(s.userId, courseKey(c.code)))
      throw Errors.conflict(
        'ALREADY_HAS_ACCESS',
        'You already have paid access to this course, so there is nothing to buy.',
      );
    const held = await this.prisma.order.findFirst({
      where: {
        studentId: s.userId,
        courseId: c.id,
        status: { in: ['paid', 'refund_pending', 'partially_refunded'] },
        approval: { not: 'rejected' },
      },
    });
    if (held)
      throw new AppError(409, 'ALREADY_PURCHASED', `You already paid for this course (${held.code}).`, {
        details: { orderId: held.id },
      });
    const processing = await this.prisma.order.findFirst({
      where: { studentId: s.userId, courseId: c.id, status: 'processing' },
    });
    if (processing)
      throw new AppError(
        409,
        'PAYMENT_IN_PROGRESS',
        `A payment for this course is being verified (${processing.code}). Do not pay again; check its status.`,
        { details: { orderId: processing.id } },
      );

    const q = await this.price(c, dto.promoCode);
    const open = await this.prisma.order.findFirst({
      where: {
        studentId: s.userId,
        courseId: c.id,
        status: { in: [...PAYABLE_STATUSES] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: { payments: true },
    });
    // Reuse the open order when nothing about the price changed; otherwise it is replaced by a fresh one.
    if (
      open &&
      open.totalPaise === q.totalPaise &&
      open.promoCode === q.promoCode &&
      open.provider === this.provider.name
    )
      return { duplicate: true, order: await this.view(open, c) };
    if (open)
      await this.prisma.order.update({
        where: { id: open.id },
        data: { status: 'cancelled', failureCode: 'REPLACED' },
      });

    let order: Order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        const o = await tx.order.create({
          data: {
            studentId: s.userId,
            courseId: c.id,
            courseCode: c.code,
            courseTitle: c.title,
            currency: q.currency,
            listPricePaise: q.listPricePaise,
            discountPaise: q.discountPaise,
            promoCode: q.promoCode,
            taxPaise: q.taxPaise,
            taxRateBp: q.taxRateBp,
            taxInclusive: q.taxInclusive,
            totalPaise: q.totalPaise,
            provider: this.provider!.name,
            source: dto.source === 'site' ? 'site' : 'academy',
            idempotencyKey: idemKey ?? null,
            expiresAt: new Date(Date.now() + this.cfg.PAYMENT_ORDER_TTL_MIN * 60_000),
          },
        });
        await this.audit.record(
          {
            action: 'order.created',
            actorId: s.userId,
            actorRole: 'student',
            targetType: 'order',
            targetId: o.id,
            detail: { order: o.code, course: c.code, totalPaise: o.totalPaise, promo: o.promoCode, source: o.source },
            ip: s.ip,
            requestId: s.requestId,
          },
          tx,
        );
        return o;
      });
    } catch (e) {
      // Two tabs at once: the partial unique index keeps one open order; return that one.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.prisma.order.findFirst({
          where: { studentId: s.userId, courseId: c.id, status: { in: ['created', 'pending', 'processing'] } },
          include: { payments: true },
        });
        if (again) return { duplicate: true, order: await this.view(again, c) };
      }
      throw e;
    }
    return { duplicate: false, order: await this.view({ ...order, payments: [] }, c) };
  }

  private async ownOrder(userId: string, orderId: string) {
    const o = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: { orderBy: { createdAt: 'desc' } }, course: true },
    });
    // Someone else's order answers exactly like a missing one (no information about other students).
    if (!o || o.studentId !== userId) throw Errors.notFound('Order not found.');
    return o;
  }

  /** Opens (or re-opens, on retry) the provider checkout for the order. */
  async initiate(s: Student, orderId: string) {
    let o = await this.ownOrder(s.userId, orderId);
    if (o.status === 'paid' || o.status === 'processing')
      throw new AppError(
        409,
        o.status === 'paid' ? 'ALREADY_PAID' : 'PAYMENT_IN_PROGRESS',
        o.status === 'paid' ? 'This order is already paid.' : 'This payment is being verified. Do not pay again.',
      );
    if (!(PAYABLE_STATUSES as readonly string[]).includes(o.status))
      throw Errors.conflict('ORDER_CLOSED', 'This order is closed. Start a new checkout from the course page.');
    if (o.expiresAt < new Date()) {
      await this.prisma.order.update({ where: { id: o.id }, data: { status: 'expired' } });
      throw Errors.conflict('ORDER_EXPIRED', 'This order expired. Start a new checkout from the course page.');
    }
    const provider = this.payments.providerFor(o.provider);
    if (!o.providerOrderId) {
      let providerOrderId: string;
      try {
        ({ providerOrderId } = await provider.createOrder({
          reference: o.code,
          amountPaise: o.totalPaise,
          currency: o.currency,
          notes: {
            orderId: o.id,
            reference: o.code,
            course: o.courseCode,
            // shown on the payment page's order summary (no personal data)
            title: o.courseTitle.slice(0, 120),
            listPaise: String(o.listPricePaise),
            discountPaise: String(o.discountPaise),
            taxPaise: String(o.taxPaise),
            taxRateBp: o.taxRateBp == null ? '' : String(o.taxRateBp),
            taxInclusive: o.taxInclusive ? '1' : '0',
          },
        }));
      } catch (e) {
        if (e instanceof ProviderUnavailable) throw this.payments.unavailable();
        throw e;
      }
      await this.prisma.order.update({ where: { id: o.id }, data: { providerOrderId } });
    }
    try {
      await this.prisma.order.update({
        where: { id: o.id },
        data: { status: 'pending', failureCode: null, failureReason: null },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw Errors.conflict('ORDER_REPLACED', 'A newer order for this course is open. Continue with that one.');
      throw e;
    }
    o = await this.ownOrder(s.userId, orderId);
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: s.userId },
      select: { email: true, phone: true, displayName: true, studentProfile: { select: { name: true } } },
    });
    await this.audit.record({
      action: 'payment.initiated',
      actorId: s.userId,
      actorRole: 'student',
      targetType: 'order',
      targetId: o.id,
      detail: { order: o.code, provider: o.provider },
      ip: s.ip,
      requestId: s.requestId,
    });
    return {
      order: await this.view(o, o.course),
      checkout: provider.checkout({
        providerOrderId: o.providerOrderId!,
        reference: o.code,
        amountPaise: o.totalPaise,
        currency: o.currency,
        courseTitle: o.courseTitle,
        student: {
          name: u.studentProfile?.name ?? u.displayName ?? undefined,
          email: u.email,
          phone: u.phone ?? undefined,
        },
        returnUrl: `${this.cfg.PUBLIC_APP_URL}/checkout.html?order=${o.id}`,
      }),
    };
  }

  /**
   * The browser callback after the provider's window closes. A valid signature only says an attempt happened
   * (AC-PAY-01: no access from this alone); the order then asks the provider directly what it holds.
   */
  async callback(s: Student, orderId: string, body: Record<string, unknown>) {
    const o = await this.ownOrder(s.userId, orderId);
    if (!o.providerOrderId) throw Errors.conflict('NOT_STARTED', 'This payment was not started.');
    const ok = this.payments.providerFor(o.provider).verifyCallback(o.providerOrderId, body);
    await this.audit.record({
      action: 'payment.callback',
      actorId: s.userId,
      actorRole: 'student',
      targetType: 'order',
      targetId: o.id,
      outcome: ok ? 'success' : 'failed',
      detail: { order: o.code, signatureOk: !!ok },
      ip: s.ip,
      requestId: s.requestId,
    });
    if (!ok)
      throw new AppError(
        400,
        'CALLBACK_INVALID',
        'The payment confirmation could not be checked. Your order status is checked with the provider instead.',
      );
    try {
      await this.payments.reconcile(o.id, 'callback');
    } catch {
      /* provider slow: the order stays pending and the webhook or the job settles it */
    }
    return this.getOrder(s.userId, orderId, false);
  }

  async cancel(s: Student, orderId: string) {
    const o = await this.ownOrder(s.userId, orderId);
    if (o.providerOrderId)
      try {
        await this.payments.reconcile(o.id);
      } catch {
        throw this.payments.unavailable(); // never cancel an order the provider may have charged
      }
    const r = await this.prisma.order.updateMany({
      where: { id: o.id, status: { in: [...PAYABLE_STATUSES] } },
      data: { status: 'cancelled', failureCode: 'CANCELLED_BY_STUDENT' },
    });
    if (!r.count) {
      const now = await this.getOrder(s.userId, orderId, false);
      throw new AppError(409, 'CANNOT_CANCEL', 'This order can no longer be cancelled.', {
        details: { status: now.status },
      });
    }
    await this.audit.record({
      action: 'order.cancelled',
      actorId: s.userId,
      actorRole: 'student',
      targetType: 'order',
      targetId: o.id,
      detail: { order: o.code },
      ip: s.ip,
      requestId: s.requestId,
    });
    return this.getOrder(s.userId, orderId, false);
  }

  async getOrder(userId: string, orderId: string, refresh: boolean) {
    let o = await this.ownOrder(userId, orderId);
    if (refresh && o.providerOrderId && ['pending', 'processing', 'failed'].includes(o.status)) {
      try {
        await this.payments.reconcile(o.id);
      } catch {
        /* show the stored state; the page says verification is still running */
      }
      o = await this.ownOrder(userId, orderId);
    }
    return this.view(o, o.course);
  }

  async paymentStatus(userId: string, paymentId: string) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (!p || p.order.studentId !== userId) throw Errors.notFound('Payment not found.');
    if (['created', 'authorized'].includes(p.status))
      try {
        await this.payments.reconcile(p.orderId);
      } catch {
        /* stored state */
      }
    const now = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    return {
      id: now.id,
      code: now.code,
      orderId: now.orderId,
      status: now.status,
      method: now.method,
      amountPaise: now.amountPaise,
      currency: now.currency,
      reference: now.providerPaymentId,
      verifiedAt: now.verifiedAt,
      failureReason: now.failureReason,
    };
  }

  async purchases(userId: string) {
    const rows = await this.prisma.order.findMany({
      where: { studentId: userId, NOT: { status: 'created', providerOrderId: null } },
      orderBy: { createdAt: 'desc' },
      include: { payments: { orderBy: { createdAt: 'desc' } }, course: true },
      take: 100,
    });
    return { items: await Promise.all(rows.map((o) => this.view(o, o.course))) };
  }

  async receipt(userId: string, orderId: string) {
    const o = await this.ownOrder(userId, orderId);
    if (!o.receiptNumber || !o.paidAt)
      throw Errors.conflict('NO_RECEIPT', 'A receipt is issued once the payment is verified.');
    const billing = (await this.settings.get('billing')).value;
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, code: true, displayName: true, studentProfile: { select: { name: true } } },
    });
    const pay = o.payments.find((p) => ['captured', 'refunded', 'partially_refunded'].includes(p.status));
    const refunds = await this.prisma.refund.findMany({
      where: { orderId: o.id, status: 'processed' },
      select: { code: true, amountPaise: true, processedAt: true },
    });
    return {
      receiptNumber: o.receiptNumber,
      // Not a GST tax invoice until OD-07 (GSTIN, invoice series) is settled; the page says so.
      kind: billing.gstin ? 'receipt_with_gstin' : 'payment_receipt',
      issuer: { name: billing.legalName || 'Yojo Cyber Academy', gstin: billing.gstin, address: billing.address },
      student: { name: u.studentProfile?.name ?? u.displayName ?? '', email: u.email, code: u.code },
      order: o.code,
      course: { title: o.courseTitle, code: o.courseCode },
      paidAt: o.paidAt,
      currency: o.currency,
      listPricePaise: o.listPricePaise,
      discountPaise: o.discountPaise,
      promoCode: o.promoCode,
      taxPaise: o.taxPaise,
      taxRateBp: o.taxRateBp,
      taxLabel: o.taxRateBp ? billing.taxLabel : null,
      taxInclusive: o.taxInclusive,
      totalPaise: o.totalPaise,
      payment: pay ? { code: pay.code, reference: pay.providerPaymentId, method: pay.method } : null,
      refunds,
      testMode: o.provider === 'test',
    };
  }

  /** Batches the student is in, with the course each runs (Academy "My courses" and the purchase page). */
  async enrolments(userId: string) {
    const rows = await this.prisma.enrolment.findMany({
      where: { studentId: userId },
      orderBy: { createdAt: 'desc' },
      select: {
        status: true,
        createdAt: true,
        batch: {
          select: {
            code: true,
            name: true,
            status: true,
            startDate: true,
            course: { select: { id: true, slug: true, title: true } },
          },
        },
      },
    });
    return { items: rows };
  }

  /** What the student sees about an order. No provider secrets, no other student's data. */
  async view(
    o: Order & { payments?: Payment[] },
    c: Pick<Course, 'id' | 'code' | 'title' | 'slug' | 'imageUrl' | 'access' | 'prerequisiteCourseId'>,
  ) {
    const pay = (o.payments ?? []).find((p) => p.status !== 'created') ?? (o.payments ?? [])[0];
    const access = await this.courses.accessFor(o.studentId, c);
    const mail = this.cfg.MAIL_DRIVER;
    return {
      id: o.id,
      code: o.code,
      status: o.status,
      approval: o.approval,
      course: { id: c.id, code: c.code, slug: c.slug, title: o.courseTitle, imageUrl: c.imageUrl },
      currency: o.currency,
      listPricePaise: o.listPricePaise,
      discountPaise: o.discountPaise,
      promoCode: o.promoCode,
      taxPaise: o.taxPaise,
      taxRateBp: o.taxRateBp,
      taxInclusive: o.taxInclusive,
      totalPaise: o.totalPaise,
      createdAt: o.createdAt,
      expiresAt: o.expiresAt,
      paidAt: o.paidAt,
      failureReason: o.failureReason,
      receiptNumber: o.receiptNumber,
      payment: pay
        ? {
            id: pay.id,
            code: pay.code,
            status: pay.status,
            method: pay.method,
            reference: pay.providerPaymentId,
            amountPaise: pay.amountPaise,
            verifiedAt: pay.verifiedAt,
          }
        : null,
      access: { state: access.state, pendingReason: access.pendingReason },
      // Delivery state of the confirmation email, as it really is (no provider = not sent).
      email: !o.receiptNumber
        ? null
        : mail === 'disabled'
          ? 'not_configured'
          : o.receiptEmailAt
            ? mail === 'dev'
              ? 'dev_mailbox'
              : 'sent'
            : 'queued',
      testMode: o.provider === 'test' || (this.provider?.name === o.provider && this.provider.testMode),
    };
  }
}
