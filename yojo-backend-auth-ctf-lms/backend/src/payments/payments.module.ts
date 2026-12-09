import { Module } from '@nestjs/common';
import { AcademyModule } from '../academy/academy.module';
import { CheckoutService } from './checkout.service';
import { FinanceService } from './finance.service';
import { PAYMENT_CONTROLLERS } from './payments.controllers';
import { PaymentsCoreModule } from './payments-core.module';

/** Course purchases over HTTP: checkout (student), webhooks (provider), Finance + Dues (admin). */
@Module({
  imports: [PaymentsCoreModule, AcademyModule],
  providers: [CheckoutService, FinanceService],
  controllers: PAYMENT_CONTROLLERS,
})
export class PaymentsModule {}
