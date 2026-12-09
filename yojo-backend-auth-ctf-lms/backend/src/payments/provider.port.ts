/**
 * Payment provider port (spec chapter 13). The order, verification, approval and access logic never talks to a
 * gateway directly: it calls this interface, so Razorpay can be swapped for another provider by adding an adapter.
 * Adapters hold the credentials; nothing secret ever leaves the server (the browser only gets public checkout
 * parameters such as Razorpay's key_id).
 */

/** A payment as the provider reports it, reduced to the fields we store. No card, UPI or bank details. */
export interface ProviderPayment {
  providerPaymentId: string;
  providerOrderId: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  amountPaise: number;
  currency: string;
  /** Method family only: card, upi, netbanking, wallet, emi, paylater. */
  method?: string;
  refundedPaise?: number;
  errorCode?: string;
  errorReason?: string;
}

export interface ProviderRefund {
  providerRefundId: string;
  providerPaymentId: string;
  amountPaise: number;
  status: 'pending' | 'processed' | 'failed';
}

/** A verified webhook delivery. Unsupported event types still parse (and are stored), with no payment/refund. */
export interface ProviderEvent {
  eventId: string;
  type: string;
  providerOrderId?: string;
  payment?: ProviderPayment;
  refund?: ProviderRefund;
}

/** What the checkout page needs to open the provider's own payment interface. */
export type CheckoutInstructions =
  | {
      kind: 'razorpay';
      keyId: string;
      orderId: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      prefill: { name?: string; email?: string; contact?: string };
      notes: Record<string, string>;
    }
  | { kind: 'redirect'; url: string };

export interface PaymentProvider {
  readonly name: string;
  /** True for the local test gateway and for Razorpay rzp_test_ keys: the UI labels such payments as tests. */
  readonly testMode: boolean;
  /** Method families switched on for this merchant account (shown on the checkout page; nothing else is shown). */
  methods(): Promise<string[]>;
  createOrder(o: {
    reference: string;
    amountPaise: number;
    currency: string;
    notes: Record<string, string>;
  }): Promise<{ providerOrderId: string }>;
  checkout(o: {
    providerOrderId: string;
    reference: string;
    amountPaise: number;
    currency: string;
    courseTitle: string;
    student: { name?: string; email: string; phone?: string };
    returnUrl: string;
  }): CheckoutInstructions;
  /**
   * Checks the browser callback (for Razorpay: HMAC_SHA256(order_id|payment_id, key_secret)). A valid callback only
   * proves the browser saw a payment attempt; the payment is verified later from the provider's API or a webhook.
   */
  verifyCallback(providerOrderId: string, body: Record<string, unknown>): { providerPaymentId: string } | null;
  /** Server-to-server: every payment attempt on an order, as the provider sees it now. */
  fetchOrderPayments(providerOrderId: string): Promise<ProviderPayment[]>;
  /** Verifies the signature on the raw body and parses the event. Throws InvalidSignature when it does not match. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): ProviderEvent;
  refund(o: { providerPaymentId: string; amountPaise: number; receipt: string }): Promise<ProviderRefund>;
}

export class InvalidSignature extends Error {
  constructor() {
    super('webhook signature does not match');
  }
}

/** The provider could not be reached or refused the call (network error, 5xx, bad credentials). */
export class ProviderUnavailable extends Error {}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
