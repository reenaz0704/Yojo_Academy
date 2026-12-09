import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TEST_OUTCOMES } from './test-gateway.provider';

const ORDER_STATUSES = [
  'created',
  'pending',
  'processing',
  'paid',
  'failed',
  'cancelled',
  'expired',
  'refund_pending',
  'refunded',
  'partially_refunded',
] as const;
const APPROVALS = ['not_required', 'awaiting_approval', 'approved', 'rejected'] as const;

export class QuoteDto {
  @ApiProperty() @IsUUID() courseId!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Za-z0-9]{3,20}$/) promoCode?: string;
}

export class CreateOrderDto extends QuoteDto {
  @ApiPropertyOptional({ enum: ['academy', 'site'] }) @IsOptional() @IsIn(['academy', 'site']) source?:
    | 'academy'
    | 'site';
}

export class OrderQuery {
  @ApiPropertyOptional({ description: '1 = ask the payment provider for the current status first' })
  @IsOptional()
  @IsIn(['0', '1'])
  refresh?: '0' | '1';
}

/** Razorpay Checkout handler fields, or the test gateway's. Signatures are checked on the server. */
export class CallbackDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) razorpay_payment_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) razorpay_order_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) razorpay_signature?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) payment_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) signature?: string;
}

export class TestGatewayCompleteDto {
  @ApiProperty() @IsString() @Length(32, 32) t!: string;
  @ApiProperty({ enum: TEST_OUTCOMES }) @IsIn(TEST_OUTCOMES) outcome!: (typeof TEST_OUTCOMES)[number];
  @ApiPropertyOptional() @IsOptional() @IsIn(['upi', 'card', 'netbanking']) method?: string;
}

export class OrderListQueryDto {
  @ApiPropertyOptional({ description: 'Order or receipt number, transaction ID, student email, name or code, course' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
  @ApiPropertyOptional({ enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: (typeof ORDER_STATUSES)[number];
  @ApiPropertyOptional({ enum: APPROVALS }) @IsOptional() @IsIn(APPROVALS) approval?: (typeof APPROVALS)[number];
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) cursor?: string;
}

export class ApproveDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ReasonDto {
  @ApiProperty() @IsString() @Length(5, 500) reason!: string;
}

export class RefundDto extends ReasonDto {
  @ApiPropertyOptional({ description: 'Paise; default = everything still refundable' })
  @IsOptional()
  @IsInt()
  @Min(1)
  amountPaise?: number;
}

export class OverrideDto extends ReasonDto {
  @ApiPropertyOptional({ description: 'The provider payment ID the evidence refers to' })
  @IsOptional()
  @Matches(/^[\w-]{6,60}$/)
  providerPaymentId?: string;
}

export class DecideDto {
  @ApiProperty({ enum: ['confirm', 'reject'] }) @IsIn(['confirm', 'reject']) decision!: 'confirm' | 'reject';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}
