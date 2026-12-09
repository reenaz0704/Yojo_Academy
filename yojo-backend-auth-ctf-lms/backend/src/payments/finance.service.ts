import { Injectable } from '@nestjs/common';
import type { OrderApproval, OrderStatus, Prisma } from '@prisma/client';
import { CoursesService } from '../academy/courses.service';
import { Errors } from '../common/errors/app-error';
import { PrismaService } from '../prisma/prisma.service';

export interface OrderListQuery {
  q?: string;
  status?: OrderStatus;
  approval?: OrderApproval;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

/**
 * Admin Finance + Dues for course purchases: every order with its payments, refunds, webhook events and audit
 * trail. Read-only here; every change goes through PaymentsService (approval, refund, reconcile, override).
 */
@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courses: CoursesService,
  ) {}

  async summary() {
    const [byStatus, byApproval, collected, refunded, overrides, failedWeek] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ['approval'], where: { status: 'paid' }, _count: { _all: true } }),
      this.prisma.payment.aggregate({
        where: { status: { in: ['captured', 'partially_refunded', 'refunded'] } },
        _sum: { amountPaise: true },
      }),
      this.prisma.refund.aggregate({ where: { status: 'processed' }, _sum: { amountPaise: true } }),
      this.prisma.dualControlAction.count({
        where: { kind: 'payment_override', status: 'awaiting_second_admin', expiresAt: { gt: new Date() } },
      }),
      this.prisma.order.count({
        where: { status: 'failed', updatedAt: { gt: new Date(Date.now() - 7 * 86_400_000) } },
      }),
    ]);
    const count = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
    return {
      currency: 'INR',
      collectedPaise: (collected._sum.amountPaise ?? 0) - (refunded._sum.amountPaise ?? 0),
      refundedPaise: refunded._sum.amountPaise ?? 0,
      awaitingApproval: byApproval.find((r) => r.approval === 'awaiting_approval')?._count._all ?? 0,
      pending: count('pending') + count('created'),
      processing: count('processing'),
      paid: count('paid'),
      failedLast7Days: failedWeek,
      refundPending: count('refund_pending'),
      mismatches: await this.prisma.payment.count({ where: { status: 'amount_mismatch' } }),
      overridesWaiting: overrides,
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
    };
  }

  async list(q: OrderListQuery) {
    const and: Prisma.OrderWhereInput[] = [];
    if (q.status) and.push({ status: q.status });
    if (q.approval) and.push({ approval: q.approval });
    if (q.from) and.push({ createdAt: { gte: new Date(q.from) } });
    if (q.to) and.push({ createdAt: { lt: new Date(new Date(q.to).getTime() + 86_400_000) } });
    const term = q.q?.trim();
    if (term)
      and.push({
        OR: [
          { code: { equals: term.toUpperCase() } },
          { providerOrderId: term },
          { receiptNumber: { equals: term.toUpperCase() } },
          { payments: { some: { OR: [{ providerPaymentId: term }, { code: term.toUpperCase() }] } } },
          { courseTitle: { contains: term, mode: 'insensitive' } },
          { courseCode: { equals: term.toUpperCase() } },
          { student: { email: { contains: term, mode: 'insensitive' } } },
          { student: { code: { equals: term.toUpperCase() } } },
          { student: { studentProfile: { name: { contains: term, mode: 'insensitive' } } } },
        ],
      });
    const where: Prisma.OrderWhereInput = and.length ? { AND: and } : {};
    const limit = Math.min(q.limit ?? 25, 100);
    const offset = q.cursor ? Number(Buffer.from(q.cursor, 'base64url').toString()) || 0 : 0;
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        include: {
          student: { select: { id: true, code: true, email: true, studentProfile: { select: { name: true } } } },
          payments: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { code: true, providerPaymentId: true, status: true, method: true },
          },
        },
      }),
    ]);
    return {
      total,
      items: rows.map((o) => ({
        id: o.id,
        code: o.code,
        createdAt: o.createdAt,
        paidAt: o.paidAt,
        status: o.status,
        approval: o.approval,
        totalPaise: o.totalPaise,
        currency: o.currency,
        course: { code: o.courseCode, title: o.courseTitle },
        student: {
          id: o.student.id,
          code: o.student.code,
          email: o.student.email,
          name: o.student.studentProfile?.name ?? null,
        },
        payment: o.payments[0] ?? null,
        provider: o.provider,
        failureCode: o.failureCode,
      })),
      nextCursor: offset + limit < total ? Buffer.from(String(offset + limit)).toString('base64url') : null,
    };
  }

  async detail(id: string) {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: {
        student: {
          select: { id: true, code: true, email: true, phone: true, studentProfile: { select: { name: true } } },
        },
        course: true,
        payments: { orderBy: { createdAt: 'asc' } },
        refunds: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!o) throw Errors.notFound('Order not found.');
    const [events, audit, overrides, enrolments, access] = await Promise.all([
      this.prisma.paymentEvent.findMany({
        where: { orderId: o.id },
        orderBy: { receivedAt: 'asc' },
        select: {
          eventId: true,
          type: true,
          signatureOk: true,
          receivedAt: true,
          processedAt: true,
          outcome: true,
          error: true,
        },
      }),
      this.prisma.auditLog.findMany({
        where: { targetType: 'order', targetId: o.id },
        orderBy: { seq: 'asc' },
        select: { at: true, action: true, actorId: true, actorRole: true, reason: true, outcome: true, detail: true },
      }),
      this.prisma.dualControlAction.findMany({
        where: { kind: 'payment_override', targetId: o.id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          code: true,
          status: true,
          reason: true,
          requestedById: true,
          secondAdminId: true,
          decisionNote: true,
          expiresAt: true,
          createdAt: true,
          payload: true,
        },
      }),
      this.prisma.enrolment.findMany({
        where: { studentId: o.studentId, batch: { courseId: o.courseId } },
        select: { status: true, batch: { select: { id: true, code: true, name: true, status: true } } },
      }),
      this.courses.accessFor(o.studentId, o.course),
    ]);
    const batches = await this.prisma.batch.findMany({
      where: { courseId: o.courseId, status: { in: ['planned', 'active'] } },
      select: { id: true, code: true, name: true, status: true, startDate: true },
    });
    return {
      id: o.id,
      code: o.code,
      status: o.status,
      approval: o.approval,
      provider: o.provider,
      providerOrderId: o.providerOrderId,
      source: o.source,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      expiresAt: o.expiresAt,
      paidAt: o.paidAt,
      decidedAt: o.decidedAt,
      decidedById: o.decidedById,
      decisionNote: o.decisionNote,
      receiptNumber: o.receiptNumber,
      receiptEmailAt: o.receiptEmailAt,
      failureCode: o.failureCode,
      failureReason: o.failureReason,
      amounts: {
        currency: o.currency,
        listPricePaise: o.listPricePaise,
        discountPaise: o.discountPaise,
        promoCode: o.promoCode,
        taxPaise: o.taxPaise,
        taxRateBp: o.taxRateBp,
        taxInclusive: o.taxInclusive,
        totalPaise: o.totalPaise,
      },
      course: { id: o.course.id, code: o.courseCode, title: o.courseTitle, slug: o.course.slug },
      student: {
        id: o.student.id,
        code: o.student.code,
        email: o.student.email,
        phone: o.student.phone,
        name: o.student.studentProfile?.name ?? null,
      },
      payments: o.payments.map((p) => ({
        id: p.id,
        code: p.code,
        providerPaymentId: p.providerPaymentId,
        status: p.status,
        source: p.source,
        amountPaise: p.amountPaise,
        currency: p.currency,
        method: p.method,
        refundedPaise: p.refundedPaise,
        failureCode: p.failureCode,
        failureReason: p.failureReason,
        verifiedAt: p.verifiedAt,
        createdAt: p.createdAt,
      })),
      refunds: o.refunds.map((r) => ({
        id: r.id,
        code: r.code,
        providerRefundId: r.providerRefundId,
        amountPaise: r.amountPaise,
        status: r.status,
        reason: r.reason,
        attempts: r.attempts,
        failureReason: r.failureReason,
        processedAt: r.processedAt,
        createdAt: r.createdAt,
      })),
      events,
      audit,
      overrides,
      access,
      enrolments,
      batches,
    };
  }

  async studentOrders(studentId: string) {
    const rows = await this.prisma.order.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        courseTitle: true,
        status: true,
        approval: true,
        totalPaise: true,
        currency: true,
        createdAt: true,
        paidAt: true,
      },
    });
    return { items: rows };
  }
}
