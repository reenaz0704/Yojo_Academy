import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppError, Errors } from '../common/errors/app-error';
import { sha256 } from '../common/crypto/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from './payments.service';
import { InvalidSignature, PAYMENT_PROVIDER, type PaymentProvider, type ProviderEvent } from './provider.port';
import { TestGatewayProvider } from './test-gateway.provider';

const MAX_EVENT_ATTEMPTS = 5;
const BAD_SIGNATURE_ALERT_PER_HOUR = 5;

/**
 * Webhook handler contract (spec 13.5): the signature is checked on the raw body before anything is parsed; every
 * delivery is stored (bad signatures with signature_ok=false); UNIQUE(provider, event_id) turns a replay into a
 * 200 no-op; processing goes through the same state machine as the callback and reconciliation.
 * The stored summary keeps IDs, statuses, amounts and the method family only, never instrument details.
 */
@Injectable()
export class WebhooksService implements OnModuleInit {
  private readonly log = new Logger('PaymentWebhooks');

  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider | null,
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  onModuleInit() {
    // The local test gateway delivers its signed webhooks to this handler, exactly like a real one would over HTTP.
    if (this.provider instanceof TestGatewayProvider)
      this.provider.deliver = (raw, headers) => this.receive('test', raw, headers);
  }

  async receive(providerName: string, raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    if (!this.provider || this.provider.name !== providerName) throw Errors.notFound();
    if (!raw?.length) throw Errors.validation('Empty webhook body.');
    let ev: ProviderEvent;
    try {
      ev = this.provider.parseWebhook(raw, headers);
    } catch (e) {
      const bad = e instanceof InvalidSignature;
      await this.prisma.paymentEvent.create({
        data: {
          provider: providerName,
          eventId: `rejected:${randomUUID()}`,
          type: bad ? 'signature_invalid' : 'unparseable',
          signatureOk: false,
          payloadHash: sha256(raw),
          processedAt: new Date(),
          outcome: 'rejected',
        },
      });
      if (bad) await this.alertOnBadSignatures(providerName);
      throw new AppError(400, bad ? 'WEBHOOK_SIGNATURE_INVALID' : 'WEBHOOK_INVALID', 'Webhook rejected.');
    }
    if (!ev.eventId) throw new AppError(400, 'WEBHOOK_INVALID', 'Webhook rejected: no event ID.');
    let row;
    try {
      row = await this.prisma.paymentEvent.create({
        data: {
          provider: providerName,
          eventId: ev.eventId.slice(0, 120),
          type: ev.type.slice(0, 60),
          signatureOk: true,
          payloadHash: sha256(raw),
          summary: this.summary(ev) as Prisma.InputJsonValue,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        return { received: true, duplicate: true };
      throw e;
    }
    await this.process(row.id, ev);
    return { received: true, duplicate: false };
  }

  private summary(ev: ProviderEvent) {
    const p = ev.payment;
    const r = ev.refund;
    return {
      type: ev.type,
      providerOrderId: ev.providerOrderId ?? null,
      payment: p
        ? {
            providerPaymentId: p.providerPaymentId,
            providerOrderId: p.providerOrderId,
            status: p.status,
            amountPaise: p.amountPaise,
            currency: p.currency,
            method: p.method ?? null,
            refundedPaise: p.refundedPaise ?? 0,
            errorCode: p.errorCode ?? null,
            errorReason: p.errorReason ?? null,
          }
        : null,
      refund: r
        ? {
            providerRefundId: r.providerRefundId,
            providerPaymentId: r.providerPaymentId,
            amountPaise: r.amountPaise,
            status: r.status,
          }
        : null,
    };
  }

  /** Applies a stored event. Errors are kept on the row and the reconciliation job tries again. */
  async process(eventRowId: string, ev: ProviderEvent) {
    let outcome = 'ignored';
    let orderId: string | null = null;
    let error: string | null = null;
    try {
      const providerOrderId = ev.payment?.providerOrderId ?? ev.providerOrderId;
      if (ev.payment && providerOrderId) {
        const order = await this.prisma.order.findUnique({
          where: { provider_providerOrderId: { provider: this.provider!.name, providerOrderId } },
          select: { id: true },
        });
        if (!order) outcome = 'unknown_order';
        else {
          orderId = order.id;
          outcome = (await this.payments.applyPayment(order.id, ev.payment, 'webhook')).changed
            ? 'applied'
            : 'no_change';
        }
      } else if (ev.refund) {
        outcome = (await this.payments.applyRefund(ev.refund)).changed ? 'applied' : 'no_change';
      }
    } catch (e) {
      error = (e as Error).message.slice(0, 300);
      outcome = 'error';
      this.log.error(`payment event ${eventRowId} failed: ${error}`);
    }
    await this.prisma.paymentEvent.update({
      where: { id: eventRowId },
      data: { processedAt: error ? null : new Date(), outcome, orderId, error, attempts: { increment: 1 } },
    });
    return outcome;
  }

  /** Worker: retries stored events that failed to apply (for example during a database restart). */
  async retryUnprocessed(): Promise<number> {
    const rows = await this.prisma.paymentEvent.findMany({
      where: { processedAt: null, signatureOk: true, attempts: { lt: MAX_EVENT_ATTEMPTS } },
      orderBy: { receivedAt: 'asc' },
      take: 100,
    });
    for (const r of rows) {
      const s = r.summary as unknown as ReturnType<WebhooksService['summary']>;
      await this.process(r.id, {
        eventId: r.eventId,
        type: s.type,
        providerOrderId: s.providerOrderId ?? undefined,
        payment: s.payment
          ? {
              ...s.payment,
              method: s.payment.method ?? undefined,
              errorCode: s.payment.errorCode ?? undefined,
              errorReason: s.payment.errorReason ?? undefined,
            }
          : undefined,
        refund: s.refund ?? undefined,
      });
    }
    return rows.length;
  }

  private async alertOnBadSignatures(provider: string) {
    const n = await this.prisma.paymentEvent.count({
      where: { provider, signatureOk: false, receivedAt: { gt: new Date(Date.now() - 3600_000) } },
    });
    if (n > BAD_SIGNATURE_ALERT_PER_HOUR)
      await this.payments.notifyAdmins({
        title: 'Payment webhooks with bad signatures',
        body: `${n} webhook deliveries in the last hour had an invalid signature and were rejected. Check the webhook secret, or someone is probing the endpoint.`,
        link: '#/admin/finance',
        dedupeKey: `webhook-badsig:${provider}:${new Date().toISOString().slice(0, 13)}`,
      });
  }
}
