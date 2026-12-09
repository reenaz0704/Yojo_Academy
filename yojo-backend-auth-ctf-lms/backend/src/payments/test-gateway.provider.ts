import { createHmac, randomBytes } from 'node:crypto';
import type Redis from 'ioredis';
import { safeEqual } from '../common/crypto/crypto.util';
import {
  InvalidSignature,
  type CheckoutInstructions,
  type PaymentProvider,
  type ProviderEvent,
  type ProviderPayment,
  type ProviderRefund,
} from './provider.port';

/** What the tester picks on the test gateway page. */
export const TEST_OUTCOMES = ['success', 'success_late', 'success_no_webhook', 'pending', 'fail', 'cancel'] as const;
export type TestOutcome = (typeof TEST_OUTCOMES)[number];

interface GatewayOrder {
  reference: string;
  amountPaise: number;
  currency: string;
  notes: Record<string, string>;
  payments: ProviderPayment[];
  refunds: ProviderRefund[];
}

const KEY = (id: string) => `testgw:order:${id}`;
const TTL_SEC = 30 * 86_400;
const LATE_WEBHOOK_MS = 15_000;
const rid = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;

/**
 * Local test gateway (PAYMENT_PROVIDER=test; config refuses it in staging and production). It behaves like a hosted
 * gateway: its own page takes the "payment", it keeps the provider-side record (Redis), it signs webhooks with
 * PAYMENT_TEST_SECRET and the API verifies them exactly like Razorpay's. No money moves and every screen says so.
 * Outcomes cover the cases the spec asks to test: success, a late webhook, a dropped webhook (reconciliation),
 * pending (authorised, not captured), failure and cancellation.
 */
export class TestGatewayProvider implements PaymentProvider {
  readonly name = 'test';
  readonly testMode = true;
  /** Set by the webhook service: hands a signed delivery to the same handler a real webhook reaches. */
  deliver: ((raw: Buffer, headers: Record<string, string>) => Promise<unknown>) | null = null;

  constructor(
    private readonly redis: Redis,
    private readonly secret: string,
  ) {}

  private sign = (data: string | Buffer) => createHmac('sha256', this.secret).update(data).digest('hex');
  /** Token in the gateway page link, so only the checkout that created the order can open its page. */
  pageToken = (providerOrderId: string) => this.sign(`page|${providerOrderId}`).slice(0, 32);

  async load(providerOrderId: string): Promise<GatewayOrder | null> {
    if (!/^tgw_order_[\w-]{8,20}$/.test(providerOrderId)) return null;
    const raw = await this.redis.get(KEY(providerOrderId));
    return raw ? (JSON.parse(raw) as GatewayOrder) : null;
  }
  private save = (id: string, o: GatewayOrder) => this.redis.set(KEY(id), JSON.stringify(o), 'EX', TTL_SEC);

  async methods(): Promise<string[]> {
    return ['upi', 'card', 'netbanking']; // owner, 13 Nov: no mobile wallets
  }

  async createOrder(o: { reference: string; amountPaise: number; currency: string; notes: Record<string, string> }) {
    const id = rid('tgw_order');
    await this.save(id, { ...o, payments: [], refunds: [] });
    return { providerOrderId: id };
  }

  checkout(o: Parameters<PaymentProvider['checkout']>[0]): CheckoutInstructions {
    // A path on the API (the page prefixes its API base). The return address is fixed by the server.
    return {
      kind: 'redirect',
      url: `/payments/test-gateway/${o.providerOrderId}?t=${this.pageToken(o.providerOrderId)}`,
    };
  }

  callbackSignature = (providerOrderId: string, paymentId: string) => this.sign(`${providerOrderId}|${paymentId}`);

  verifyCallback(providerOrderId: string, body: Record<string, unknown>) {
    const paymentId = typeof body.payment_id === 'string' ? body.payment_id : '';
    const sig = typeof body.signature === 'string' ? body.signature : '';
    if (!/^tgw_pay_[\w-]{8,20}$/.test(paymentId) || !/^[a-f0-9]{64}$/.test(sig)) return null;
    return safeEqual(this.callbackSignature(providerOrderId, paymentId), sig) ? { providerPaymentId: paymentId } : null;
  }

  async fetchOrderPayments(providerOrderId: string): Promise<ProviderPayment[]> {
    return (await this.load(providerOrderId))?.payments ?? [];
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent {
    const sig = String(headers['x-yojo-test-signature'] ?? '');
    if (!/^[a-f0-9]{64}$/.test(sig) || !safeEqual(this.sign(rawBody), sig)) throw new InvalidSignature();
    const body = JSON.parse(rawBody.toString('utf8')) as Omit<ProviderEvent, 'eventId'>;
    return { ...body, eventId: String(headers['x-yojo-test-event-id'] ?? '') };
  }

  /** Builds and signs a webhook body (also used by the automated tests to send replays and forgeries). */
  signedEvent(e: Omit<ProviderEvent, 'eventId'>, eventId = rid('evt')) {
    const raw = Buffer.from(JSON.stringify(e));
    return { raw, headers: { 'x-yojo-test-signature': this.sign(raw), 'x-yojo-test-event-id': eventId } };
  }

  private async emit(e: Omit<ProviderEvent, 'eventId'>, delayMs = 0) {
    const send = async () => {
      if (!this.deliver) return;
      const { raw, headers } = this.signedEvent(e);
      await this.deliver(raw, headers).catch(() => undefined); // like a real gateway: a failed delivery is just lost
    };
    if (delayMs) setTimeout(() => void send(), delayMs).unref();
    else await send();
  }

  /** The tester's choice on the gateway page. Returns the browser callback fields for the checkout page. */
  async complete(providerOrderId: string, outcome: TestOutcome, method: string) {
    const o = await this.load(providerOrderId);
    if (!o) return null;
    if (outcome === 'cancel') return { cancelled: true as const, orderId: o.notes.orderId };
    // A payment left authorised by an earlier "pending" choice is captured, not paid twice.
    let p = o.payments.find((x) => x.status === 'authorized');
    if (!p) {
      p = {
        providerPaymentId: rid('tgw_pay'),
        providerOrderId,
        status: 'created',
        amountPaise: o.amountPaise,
        currency: o.currency,
        method: ['upi', 'card', 'netbanking'].includes(method) ? method : 'upi',
        refundedPaise: 0,
      };
      o.payments.push(p);
    }
    if (outcome === 'fail') {
      p.status = 'failed';
      p.errorCode = 'BAD_REQUEST_ERROR';
      p.errorReason = 'The test bank declined this payment.';
    } else p.status = outcome === 'pending' ? 'authorized' : 'captured';
    await this.save(providerOrderId, o);
    const type =
      p.status === 'captured' ? 'payment.captured' : p.status === 'failed' ? 'payment.failed' : 'payment.authorized';
    if (outcome !== 'success_no_webhook')
      await this.emit({ type, providerOrderId, payment: { ...p } }, outcome === 'success_late' ? LATE_WEBHOOK_MS : 0);
    return {
      cancelled: false as const,
      orderId: o.notes.orderId,
      paymentId: p.providerPaymentId,
      signature: this.callbackSignature(providerOrderId, p.providerPaymentId),
    };
  }

  async refund(r: { providerPaymentId: string; amountPaise: number; receipt: string }): Promise<ProviderRefund> {
    const orderId = r.receipt.split('|')[1] ?? '';
    const o = orderId ? await this.load(orderId) : null;
    const p = o?.payments.find((x) => x.providerPaymentId === r.providerPaymentId);
    if (!o || !p || (p.status !== 'captured' && p.status !== 'refunded'))
      throw new Error('test gateway: no captured payment to refund');
    const refund: ProviderRefund = {
      providerRefundId: rid('tgw_rfnd'),
      providerPaymentId: p.providerPaymentId,
      amountPaise: r.amountPaise,
      status: 'pending',
    };
    p.refundedPaise = (p.refundedPaise ?? 0) + r.amountPaise;
    if (p.refundedPaise >= p.amountPaise) p.status = 'refunded';
    o.refunds.push({ ...refund, status: 'processed' });
    await this.save(orderId, o);
    // Like Razorpay: the API answers "pending" and a refund.processed webhook follows.
    void this.emit(
      { type: 'refund.processed', providerOrderId: orderId, refund: { ...refund, status: 'processed' } },
      50,
    );
    return refund;
  }
}
