import { Module } from '@nestjs/common';
import type Redis from 'ioredis';
import { NotificationsService } from '../academy/notifications.service';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { REDIS } from '../redis/redis.module';
import { PaymentsNotifier } from './payments.notifier';
import { PaymentsService } from './payments.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider.port';
import { RazorpayProvider } from './razorpay.provider';
import { TestGatewayProvider } from './test-gateway.provider';
import { WebhooksService } from './webhooks.service';

/**
 * The payment state machine, the provider adapter, webhook processing and the receipt email, without HTTP
 * controllers, so the API and the worker (reconciliation, expiry, outbox) share exactly the same code.
 * PAYMENT_PROVIDER=none gives a null provider: checkout reports that online payment is off and creates nothing.
 */
@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [APP_CONFIG, REDIS],
      useFactory: (cfg: AppConfig, redis: Redis): PaymentProvider | null =>
        cfg.PAYMENT_PROVIDER === 'razorpay'
          ? new RazorpayProvider(cfg.RAZORPAY_KEY_ID!, cfg.RAZORPAY_KEY_SECRET!, cfg.RAZORPAY_WEBHOOK_SECRET!)
          : cfg.PAYMENT_PROVIDER === 'test'
            ? new TestGatewayProvider(redis, cfg.PAYMENT_TEST_SECRET!)
            : null,
    },
    NotificationsService,
    PaymentsService,
    WebhooksService,
    PaymentsNotifier,
  ],
  exports: [PAYMENT_PROVIDER, PaymentsService, WebhooksService],
})
export class PaymentsCoreModule {}
