-- Course purchases and payments (spec v2.0 chapter 13): orders, payment attempts, webhook events, refunds.
CREATE SEQUENCE IF NOT EXISTS order_code_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS payment_code_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS refund_code_seq START 1001;
CREATE SEQUENCE IF NOT EXISTS receipt_number_seq START 1001;
-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('created', 'pending', 'processing', 'paid', 'failed', 'cancelled', 'expired', 'refund_pending', 'refunded', 'partially_refunded');

-- CreateEnum
CREATE TYPE "OrderApproval" AS ENUM ('not_required', 'awaiting_approval', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('created', 'authorized', 'captured', 'failed', 'amount_mismatch', 'refunded', 'partially_refunded');

-- CreateEnum
CREATE TYPE "PaymentSource" AS ENUM ('gateway', 'override');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('pending', 'processed', 'failed');

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT ('ORD-'::text || (nextval('order_code_seq'::regclass))::text),
    "student_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "course_code" TEXT NOT NULL,
    "course_title" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "list_price_paise" INTEGER NOT NULL,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "promo_code" TEXT,
    "tax_paise" INTEGER NOT NULL DEFAULT 0,
    "tax_rate_bp" INTEGER,
    "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "total_paise" INTEGER NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'created',
    "approval" "OrderApproval" NOT NULL DEFAULT 'not_required',
    "provider" TEXT NOT NULL,
    "provider_order_id" TEXT,
    "source" TEXT NOT NULL DEFAULT 'academy',
    "idempotency_key" TEXT,
    "failure_code" TEXT,
    "failure_reason" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "decided_by" UUID,
    "decision_note" TEXT,
    "entitlement_id" UUID,
    "receipt_number" TEXT,
    "receipt_email_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT ('PY-'::text || (nextval('payment_code_seq'::regclass))::text),
    "order_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_payment_id" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'created',
    "source" "PaymentSource" NOT NULL DEFAULT 'gateway',
    "amount_paise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "method" TEXT,
    "refunded_paise" INTEGER NOT NULL DEFAULT 0,
    "failure_code" TEXT,
    "failure_reason" TEXT,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "signature_ok" BOOLEAN NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "summary" JSONB NOT NULL DEFAULT '{}',
    "order_id" UUID,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),
    "outcome" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL DEFAULT ('RF-'::text || (nextval('refund_code_seq'::regclass))::text),
    "order_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_refund_id" TEXT,
    "amount_paise" INTEGER NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'pending',
    "reason" TEXT NOT NULL,
    "requested_by" UUID,
    "failure_reason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "orders_code_key" ON "orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "orders_receipt_number_key" ON "orders"("receipt_number");

-- CreateIndex
CREATE INDEX "orders_student_id_created_at_idx" ON "orders"("student_id", "created_at");

-- CreateIndex
CREATE INDEX "orders_status_updated_at_idx" ON "orders"("status", "updated_at");

-- CreateIndex
CREATE INDEX "orders_approval_status_idx" ON "orders"("approval", "status");

-- CreateIndex
CREATE INDEX "orders_course_id_idx" ON "orders"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_provider_provider_order_id_key" ON "orders"("provider", "provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_student_id_idempotency_key_key" ON "orders"("student_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "payments_code_key" ON "payments"("code");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_provider_payment_id_key" ON "payments"("provider", "provider_payment_id");

-- CreateIndex
CREATE INDEX "payment_events_processed_at_received_at_idx" ON "payment_events"("processed_at", "received_at");

-- CreateIndex
CREATE INDEX "payment_events_order_id_idx" ON "payment_events"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_provider_event_id_key" ON "payment_events"("provider", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_code_key" ON "refunds"("code");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_status_idx" ON "refunds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_provider_refund_id_key" ON "refunds"("provider", "provider_refund_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Amounts are whole paise and never negative; the total is the list price less the discount, plus tax when the
-- tax is added on top (an inclusive tax is already inside the price).
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_ok" CHECK (
  list_price_paise > 0 AND discount_paise >= 0 AND discount_paise <= list_price_paise AND tax_paise >= 0
  AND total_paise = list_price_paise - discount_paise + CASE WHEN tax_inclusive THEN 0 ELSE tax_paise END
);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amounts_ok" CHECK (amount_paise >= 0 AND refunded_paise >= 0 AND refunded_paise <= amount_paise);
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_ok" CHECK (amount_paise > 0);

-- At most one open or paid order per student and course: a second checkout reuses the open order, and a course that
-- is already paid for cannot be bought again (no duplicate payment, no duplicate access).
CREATE UNIQUE INDEX orders_one_open_per_course ON "orders" (student_id, course_id)
  WHERE status IN ('created', 'pending', 'processing', 'paid');
