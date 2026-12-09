import { Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { safeEqual } from '../common/crypto/crypto.util';
import {
  InvalidSignature,
  ProviderUnavailable,
  type CheckoutInstructions,
  type PaymentProvider,
  type ProviderEvent,
  type ProviderPayment,
  type ProviderRefund,
} from './provider.port';

const API = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 10_000;
const METHOD_KEYS = ['upi', 'card', 'netbanking', 'emi', 'paylater']; // owner, 13 Nov: no mobile wallets

interface RzpPayment {
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
  method?: string;
  amount_refunded?: number;
  error_code?: string | null;
  error_description?: string | null;
}
interface RzpRefund {
  id: string;
  payment_id: string;
  amount: number;
  status: string;
}

const hmacHex = (secret: string, data: string | Buffer) => createHmac('sha256', secret).update(data).digest('hex');

const toPayment = (p: RzpPayment): ProviderPayment => ({
  providerPaymentId: p.id,
  providerOrderId: p.order_id,
  status: (['created', 'authorized', 'captured', 'failed', 'refunded'].includes(p.status)
    ? p.status
    : 'created') as ProviderPayment['status'],
  amountPaise: p.amount,
  currency: p.currency,
  method: p.method,
  refundedPaise: p.amount_refunded ?? 0,
  errorCode: p.error_code ?? undefined,
  errorReason: p.error_description ?? undefined,
});
const toRefund = (r: RzpRefund): ProviderRefund => ({
  providerRefundId: r.id,
  providerPaymentId: r.payment_id,
  amountPaise: r.amount,
  status: r.status === 'processed' ? 'processed' : r.status === 'failed' ? 'failed' : 'pending',
});

/**
 * Razorpay Orders + Checkout (spec 13.2, 13.5). The key secret signs API calls and checks the checkout callback;
 * the webhook secret checks X-Razorpay-Signature over the raw body. Only key_id goes to the browser.
 */
export class RazorpayProvider implements PaymentProvider {
  readonly name = 'razorpay';
  readonly testMode: boolean;
  private readonly log = new Logger('Razorpay');
  private methodsCache: { at: number; list: string[] } | null = null;

  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string,
  ) {
    this.testMode = keyId.startsWith('rzp_test_');
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: object, auth = 'secret'): Promise<T> {
    const basic = Buffer.from(`${this.keyId}:${auth === 'secret' ? this.keySecret : ''}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(API + path, {
        method,
        headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new ProviderUnavailable(`Razorpay unreachable: ${(e as Error).name}`);
    }
    const json = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; description?: string } };
    if (!res.ok) {
      // The error description never contains our secrets; it is logged without the request body.
      this.log.warn(
        `Razorpay ${method} ${path.split('/').slice(0, 2).join('/')} → ${res.status} ${json.error?.code ?? ''}`,
      );
      throw new ProviderUnavailable(json.error?.description ?? `Razorpay answered ${res.status}`);
    }
    return json;
  }

  async methods(): Promise<string[]> {
    if (this.methodsCache && Date.now() - this.methodsCache.at < 10 * 60_000) return this.methodsCache.list;
    try {
      // Public endpoint (key_id only), the same one Razorpay Checkout uses to decide what to show.
      const m = await this.call<Record<string, unknown>>('GET', '/methods', undefined, 'public');
      const on = (v: unknown) =>
        v === true || (v !== null && typeof v === 'object' && Object.values(v as object).some((x) => x === true));
      const list = METHOD_KEYS.filter((k) => on(m[k]));
      this.methodsCache = { at: Date.now(), list };
      return list;
    } catch {
      return []; // unknown: the page shows no list and Razorpay's window shows what is enabled
    }
  }

  async createOrder(o: { reference: string; amountPaise: number; currency: string; notes: Record<string, string> }) {
    const r = await this.call<{ id: string }>('POST', '/orders', {
      amount: o.amountPaise,
      currency: o.currency,
      receipt: o.reference.slice(0, 40),
      notes: o.notes,
    });
    return { providerOrderId: r.id };
  }

  checkout(o: Parameters<PaymentProvider['checkout']>[0]): CheckoutInstructions {
    return {
      kind: 'razorpay',
      keyId: this.keyId,
      orderId: o.providerOrderId,
      amount: o.amountPaise,
      currency: o.currency,
      name: 'Yojo Cyber Academy',
      description: o.courseTitle.slice(0, 255),
      prefill: { name: o.student.name, email: o.student.email, contact: o.student.phone },
      notes: { reference: o.reference },
    };
  }

  verifyCallback(providerOrderId: string, body: Record<string, unknown>) {
    const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
    const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
    const sig = typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';
    if (!/^pay_\w+$/.test(paymentId) || orderId !== providerOrderId || !/^[a-f0-9]{64}$/.test(sig)) return null;
    return safeEqual(hmacHex(this.keySecret, `${orderId}|${paymentId}`), sig) ? { providerPaymentId: paymentId } : null;
  }

  async fetchOrderPayments(providerOrderId: string): Promise<ProviderPayment[]> {
    const r = await this.call<{ items: RzpPayment[] }>(
      'GET',
      `/orders/${encodeURIComponent(providerOrderId)}/payments`,
    );
    return (r.items ?? []).map(toPayment);
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent {
    const sig = String(headers['x-razorpay-signature'] ?? '');
    if (!/^[a-f0-9]{64}$/.test(sig) || !safeEqual(hmacHex(this.webhookSecret, rawBody), sig))
      throw new InvalidSignature();
    const body = JSON.parse(rawBody.toString('utf8')) as {
      event: string;
      payload?: {
        payment?: { entity: RzpPayment };
        order?: { entity: { id: string } };
        refund?: { entity: RzpRefund };
      };
    };
    const eventId = String(headers['x-razorpay-event-id'] ?? '');
    const payment = body.payload?.payment?.entity;
    const refund = body.payload?.refund?.entity;
    return {
      // Razorpay always sends X-Razorpay-Event-Id; without it the body hash keeps replays idempotent.
      eventId: eventId || `sha:${hmacHex('event-id', rawBody)}`,
      type: body.event,
      providerOrderId: payment?.order_id ?? body.payload?.order?.entity.id,
      payment: payment ? toPayment(payment) : undefined,
      refund: refund ? toRefund(refund) : undefined,
    };
  }

  async refund(o: { providerPaymentId: string; amountPaise: number; receipt: string }): Promise<ProviderRefund> {
    const r = await this.call<RzpRefund>('POST', `/payments/${encodeURIComponent(o.providerPaymentId)}/refund`, {
      amount: o.amountPaise,
      receipt: o.receipt.slice(0, 40),
    });
    return toRefund(r);
  }
}
