import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentSession,
  Public,
  RateLimit,
  RequirePermission,
  RequireReason,
  Roles,
  SkipCsrf,
  EverydayStepUp,
} from '../common/decorators/auth.decorators';
import { Errors } from '../common/errors/app-error';
import type { AppRequest } from '../common/http/request-context';
import { containsPaymentSecret } from '../common/text/sensitive';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';
import { metaOf } from '../identity/http';
import { CheckoutService } from './checkout.service';
import { FinanceService } from './finance.service';
import {
  ApproveDto,
  CallbackDto,
  CreateOrderDto,
  DecideDto,
  OrderListQueryDto,
  OrderQuery,
  OverrideDto,
  QuoteDto,
  ReasonDto,
  RefundDto,
  TestGatewayCompleteDto,
} from './payments.dto';
import { PaymentsService } from './payments.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider.port';
import { TestGatewayProvider } from './test-gateway.provider';
import { testGatewayPage } from './test-gateway.page';
import { WebhooksService } from './webhooks.service';

type Session = NonNullable<AppRequest['session']>;
const actorOf = (s: Session, req: AppRequest) => ({ userId: s.userId, ...metaOf(req) });
const slugOk = (s: string) => {
  if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(s)) throw Errors.notFound('This course is not available.');
  return s;
};
/** Spec PAY-R09 / AC-PAY-10: free text with a card number, "CVV" or "UPI PIN" is refused. */
const clean = (...texts: (string | undefined)[]) => {
  if (texts.some((t) => t && containsPaymentSecret(t)))
    throw Errors.validation('Never type card numbers, CVV or UPI PIN here.', 'reason');
};
const idem = (key?: string) => (key && /^[\w-]{8,80}$/.test(key) ? key : undefined);

/** What anyone may see before signing in: whether online payment is on, and a course's checkout summary. */
@ApiTags('checkout')
@Controller('checkout')
export class CheckoutPublicController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get('config')
  @Public()
  config() {
    return this.checkout.config();
  }

  /** Course, server price and (for a signed-in student) their details, access state and current order. */
  @Get('courses/:slug')
  @Public()
  course(@Param('slug') slug: string, @Req() req: AppRequest) {
    const s = req.session;
    return this.checkout.summary(
      slugOk(slug),
      s && s.role === 'student' && s.scope === 'full' && (s.aud ?? 'lms') === 'lms' ? s.userId : undefined,
    );
  }
}

/** The signed-in student's checkout: one flow whether it started in the Academy or on the public site. */
@ApiTags('student: checkout')
@Controller()
@Roles('student')
export class StudentCheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('checkout/quote')
  @HttpCode(200)
  quote(@Body() dto: QuoteDto, @CurrentSession() s: Session) {
    return this.checkout.quote(s.userId, dto.courseId, dto.promoCode);
  }

  @Post('checkout/orders')
  @HttpCode(201)
  @RateLimit('checkout_ip')
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Same key returns the same order' })
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
    @Headers('idempotency-key') key?: string,
  ) {
    const r = await this.checkout.createOrder(actorOf(s, req), dto, idem(key));
    if (r.duplicate) res.status(200);
    return r.order;
  }

  @Get('checkout/orders/:orderId')
  order(@Param('orderId', new ParseUUIDPipe()) id: string, @Query() q: OrderQuery, @CurrentSession() s: Session) {
    return this.checkout.getOrder(s.userId, id, q.refresh === '1');
  }

  @Post('payments/:orderId/initiate')
  @HttpCode(200)
  @RateLimit('checkout_ip')
  initiate(@Param('orderId', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session, @Req() req: AppRequest) {
    return this.checkout.initiate(actorOf(s, req), id);
  }

  @Post('payments/:orderId/callback')
  @HttpCode(200)
  callback(
    @Param('orderId', new ParseUUIDPipe()) id: string,
    @Body() dto: CallbackDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    return this.checkout.callback(actorOf(s, req), id, dto as Record<string, unknown>);
  }

  @Post('payments/:orderId/cancel')
  @HttpCode(200)
  cancel(@Param('orderId', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session, @Req() req: AppRequest) {
    return this.checkout.cancel(actorOf(s, req), id);
  }

  @Get('payments/:paymentId/status')
  status(@Param('paymentId', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session) {
    return this.checkout.paymentStatus(s.userId, id);
  }

  @Get('student/purchases')
  purchases(@CurrentSession() s: Session) {
    return this.checkout.purchases(s.userId);
  }

  @Get('student/purchases/:orderId/receipt')
  receipt(@Param('orderId', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session) {
    return this.checkout.receipt(s.userId, id);
  }

  @Get('student/enrollments')
  enrolments(@CurrentSession() s: Session) {
    return this.checkout.enrolments(s.userId);
  }
}

/** Provider webhooks: no session and no CSRF token; the signature over the raw body is the authentication. */
@ApiTags('payments: webhooks')
@Controller('payments/webhooks')
export class PaymentWebhooksController {
  constructor(private readonly webhooks: WebhooksService) {}

  @Post(':provider')
  @Public()
  @SkipCsrf()
  @RateLimit('webhook_ip')
  @HttpCode(200)
  receive(@Param('provider') provider: string, @Req() req: AppRequest & { rawBody?: Buffer }) {
    if (!/^[a-z]{2,20}$/.test(provider)) throw Errors.notFound();
    return this.webhooks.receive(provider, req.rawBody, req.headers);
  }
}

/** The local test gateway's own pages (PAYMENT_PROVIDER=test only; 404 everywhere else). */
@ApiTags('payments: test gateway')
@Controller('payments/test-gateway')
export class TestGatewayController {
  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider | null,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private gw(): TestGatewayProvider {
    if (!(this.provider instanceof TestGatewayProvider)) throw Errors.notFound();
    return this.provider;
  }

  @Get(':id')
  @Public()
  async page(@Param('id') id: string, @Query('t') t: string, @Res() res: Response) {
    const gw = this.gw();
    const o = await gw.load(id);
    if (!o || t !== gw.pageToken(id)) throw Errors.notFound();
    res
      .status(200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'",
      )
      .send(
        testGatewayPage({
          providerOrderId: id,
          token: t,
          reference: o.reference,
          amountPaise: o.amountPaise,
          currency: o.currency,
          payments: o.payments,
          notes: o.notes,
        }),
      );
  }

  @Post(':id/complete')
  @Public()
  @SkipCsrf()
  @HttpCode(200)
  async complete(@Param('id') id: string, @Body() dto: TestGatewayCompleteDto) {
    const gw = this.gw();
    if (dto.t !== gw.pageToken(id)) throw Errors.notFound();
    const r = await gw.complete(id, dto.outcome, dto.method ?? 'upi');
    if (!r) throw Errors.notFound();
    // The return address is fixed by the server (no redirect target ever comes from the request).
    const back = new URL(`${this.cfg.PUBLIC_APP_URL}/checkout.html`);
    back.searchParams.set('order', r.orderId);
    if (r.cancelled) back.searchParams.set('cancelled', '1');
    else {
      back.searchParams.set('tgw_payment_id', r.paymentId);
      back.searchParams.set('tgw_signature', r.signature);
    }
    return { redirect: back.toString() };
  }
}

/** Admin Finance + Dues: course purchases. Viewing needs finance.view; anything that changes money needs finance.act. */
@ApiTags('admin: finance')
@Controller('admin/finance')
@Roles('admin')
export class AdminFinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('summary')
  @RequirePermission('finance.view')
  summary() {
    return this.finance.summary();
  }

  @Get('orders')
  @RequirePermission('finance.view')
  list(@Query() q: OrderListQueryDto) {
    return this.finance.list(q);
  }

  @Get('orders/:id')
  @RequirePermission('finance.view')
  detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.finance.detail(id);
  }

  @Get('students/:id/orders')
  @RequirePermission('finance.view')
  studentOrders(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.finance.studentOrders(id);
  }

  @Post('orders/:id/reconcile')
  @RequirePermission('finance.act', 'Y')
  @HttpCode(200)
  async reconcile(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.payments.reconcile(id);
    return this.finance.detail(id);
  }

  @Post('orders/:id/approve')
  @RequirePermission('finance.act', 'Y')
  @EverydayStepUp('window')
  @HttpCode(200)
  async approve(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    clean(dto.note);
    await this.payments.approve(id, actorOf(s, req), dto.note);
    return this.finance.detail(id);
  }

  @Post('orders/:id/reject')
  @RequirePermission('finance.act', 'Y')
  @RequireReason()
  @EverydayStepUp('window')
  @HttpCode(200)
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReasonDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    clean(dto.reason);
    await this.payments.reject(id, dto.reason, actorOf(s, req));
    return this.finance.detail(id);
  }

  @Post('orders/:id/refunds')
  @RequirePermission('finance.act', 'Y')
  @RequireReason()
  @EverydayStepUp('fresh')
  @HttpCode(201)
  async refund(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RefundDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    clean(dto.reason);
    const r = await this.payments.refund(id, dto.amountPaise ?? null, dto.reason, actorOf(s, req));
    return {
      refund: { id: r.id, code: r.code, status: r.status, amountPaise: r.amountPaise, failureReason: r.failureReason },
      order: await this.finance.detail(id),
    };
  }

  @Post('orders/:id/override')
  @RequirePermission('finance.act', 'Y')
  @RequireReason()
  @EverydayStepUp('window')
  @HttpCode(201)
  override(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: OverrideDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    clean(dto.reason);
    return this.payments.requestOverride(id, dto.reason, dto.providerPaymentId, actorOf(s, req));
  }

  @Post('overrides/:id/decide')
  @RequirePermission('finance.act', 'Y')
  @EverydayStepUp('window')
  @HttpCode(200)
  decide(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DecideDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    clean(dto.note);
    if (dto.decision === 'reject' && (!dto.note || dto.note.trim().length < 5)) throw Errors.reasonRequired();
    return this.payments.decideOverride(id, dto.decision, dto.note, actorOf(s, req));
  }
}

export const PAYMENT_CONTROLLERS = [
  CheckoutPublicController,
  StudentCheckoutController,
  PaymentWebhooksController,
  TestGatewayController,
  AdminFinanceController,
];
