import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { MAIL_PORT, type MailPort } from '../identity/mail/mail.port';
import { OutboxService } from '../jobs/outbox.service';
import { PrismaService } from '../prisma/prisma.service';

const rupees = (paise: number) =>
  `Rs ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Payment confirmation email (worker, via the outbox, written in the same transaction that verified the payment).
 * receipt_email_at is set only after the mail provider accepted the message, so the pages never claim an email
 * went out when it did not. With MAIL_DRIVER=disabled nothing is sent and the order shows "not configured".
 */
@Injectable()
export class PaymentsNotifier implements OnModuleInit {
  constructor(
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    @Inject(MAIL_PORT) private readonly mail: MailPort,
  ) {}

  onModuleInit() {
    this.outbox.handlers.set('payment.receipt.email', async (p) => {
      const { orderId } = p as { orderId: string };
      const o = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: {
          student: { select: { email: true, status: true } },
          payments: { where: { status: 'captured' }, take: 1 },
        },
      });
      if (!o || !o.receiptNumber || o.receiptEmailAt || this.cfg.MAIL_DRIVER === 'disabled') return;
      const lines = [
        `Thank you. Your payment for ${o.courseTitle} is verified.`,
        '',
        `Order: ${o.code}`,
        `Receipt: ${o.receiptNumber}`,
        `Amount paid: ${rupees(o.totalPaise)}`,
        o.payments[0] ? `Transaction reference: ${o.payments[0].providerPaymentId}` : '',
        `Paid on: ${o.paidAt?.toISOString().slice(0, 10)}`,
        '',
        o.approval === 'approved'
          ? 'Your access to the course is active. An admin adds you to a batch that runs it; lessons open then.'
          : 'An admin now approves your access and adds you to a batch that runs this course. You will get a notification when it opens.',
        '',
        `Your receipt and order status: ${this.cfg.PUBLIC_APP_URL}/academy.html#/courses/purchases`,
        o.provider === 'test' ? '\nTEST PAYMENT: this order used the local test gateway; no money was charged.' : '',
      ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
      await this.mail.send({
        to: o.student.email,
        template: 'payment_receipt',
        subject: `Payment received: ${o.courseTitle} (${o.code})`,
        text: lines.join('\n'),
      });
      await this.prisma.order.update({ where: { id: o.id }, data: { receiptEmailAt: new Date() } });
    });
  }
}
