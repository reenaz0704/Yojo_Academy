# Course purchases and payments (3 Nov 2026)

One checkout for both entry points. The Student Academy (Cyber Arsenal) and the public site (Training / Courses)
both send the student to `checkout.html`. They use the same API, pricing, verification and access rules.
Spec v2.0 chapter 13 is the source; this note records what is built, how to switch on live payments and what is still open.

## Buttons (owner's decision, 3 Nov: no counsellor form on Enroll Now)

| Who | Paid course with a price | Paid course without a price | Already bought |
|---|---|---|---|
| Signed-in student (Student Academy or public site) | **Buy Now** → `checkout.html?course=<slug>&from=academy|site` | **Buy Now** too; checkout says the price is not published yet and takes no payment | "Payment pending", "Paid · awaiting approval" or "Purchased · awaiting batch" → the order page |
| Visitor (public site, not signed in) | **Enroll Now** → `login.html?mode=signup&next=checkout.html?course=<slug>&from=site` → registration (or "Log in here") → straight on to checkout for the same course | **Enroll Now** the same way | n/a |
Both pages read the same live catalog (`GET /courses`, `GET /student/courses`). Without the API they keep their demo listing.
If a visitor is not signed in, checkout sends them to `login.html?next=checkout.html?course=…`. After sign-in or sign-up,
`login.html` returns to that checkout. Only `checkout.html` with its own parameters is accepted, so the link can't redirect anywhere else.

## Flow (server side)

1. `POST /checkout/orders {courseId, promoCode?}` (+ `Idempotency-Key`). The amount comes from `courses.price_paise`,
   an active code in Settings → promos, and the tax rule in Settings → billing. The client never sends an amount
   (an extra `totalPaise` field is rejected). There is one open or paid order per student and course (a partial unique index).
   A repeated request returns the same order.
2. `POST /payments/:orderId/initiate` creates the provider order (once) and returns what the page needs to open the provider:
   Razorpay Checkout, or a redirect to the test gateway. A retry reuses the same order and the same provider order.
3. The provider's page takes the payment. The browser callback `POST /payments/:orderId/callback` only *proves an attempt*:
   the API checks its signature, then asks the provider itself (`fetchOrderPayments`). The callback alone grants nothing (AC-PAY-01).
4. A payment is **verified** only from the provider's record, either a signed webhook (`POST /payments/webhooks/:provider`,
   HMAC over the raw body) or a server-to-server fetch, and only when the amount, currency and provider order match.
   A mismatch gives `amount_mismatch`, no access, and an alert to admins. Webhooks are stored in `payment_events` with
   UNIQUE(provider, event_id), so a replay is a no-op. Bad signatures are stored with `signature_ok=false` and answered with 400.
5. Verified → order `paid`, receipt number `YJ-RCPT-n`, and the confirmation email is queued (outbox, sent by the worker).
   By default (OD-12) the order is then **awaiting approval**.
6. An admin approves (Finance + Dues, MFA step-up). This grants entitlement `course:<CODE>` (source `payment`) for that
   course only. The course opens when the student is in a batch that runs it (an admin assigns the batch). Reject = a full refund.
7. Refunds (full or partial, fresh MFA + reason) go through the provider and are confirmed by `refund.processed`. A full
   refund revokes the course entitlement (PAY-R08); progress is kept.
8. Override (spec 13.4): if the provider confirms a payment out of band, one admin requests it with a reason and a second
   admin confirms. The order is reconciled first, so an override is never needed when the provider already shows the payment.

Worker jobs: `payments.reconcile` every 10 min (orders waiting 15+ min, plus failed refunds), `payments.expire` hourly
(unpaid orders after `PAYMENT_ORDER_TTL_MIN`, default 24 h, after one last provider check), and `payments.events` every 5 min
(stored webhook events that failed to apply).

Order states: created → pending → (processing) → paid → refund_pending → refunded / partially_refunded; or failed (retry
allowed on the same order), cancelled, expired. Approval: not_required → awaiting_approval → approved / rejected.

## Switching on live payments (Razorpay): checklist

| Step | Setting / where |
|---|---|
| Razorpay merchant account (KYC done), live mode on | Razorpay dashboard |
| API keys (Key ID + Key Secret) | `RAZORPAY_KEY_ID=rzp_live_…`, `RAZORPAY_KEY_SECRET` (secrets manager, never in a page) |
| Webhook to `https://<api-domain>/api/v1/payments/webhooks/razorpay`, events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed` | Razorpay → Webhooks; its secret → `RAZORPAY_WEBHOOK_SECRET` |
| Auto-capture on (Settings → Payment capture) | Razorpay dashboard. Without it payments stay "authorised" |
| Select the provider | `PAYMENT_PROVIDER=razorpay` (the API refuses to start if any Razorpay key is missing) |
| Approval rule (OD-12) | `PAYMENT_AUTO_APPROVE=false` (default, manual) or `true` |
| Support address shown on checkout and receipts | `PAYMENT_SUPPORT_EMAIL` |
| Course prices | Admin → Courses → price for each paid course. No price means "Price on request": only Enroll Now shows |
| Tax / GST (OD-07) | Admin → System Settings → billing: `taxRateBp` (1800 = 18%), `pricesIncludeTax`, `legalName`, `gstin`, `address`. Empty rate = no tax line |
| Real email delivery (OI-01) | Until a mail provider exists, confirmation emails are written to `.dev-mail` locally, and production refuses to start |
| Content Security Policy (NGINX) | allow `https://checkout.razorpay.com` (script, frame) and `https://api.razorpay.com` (frame/connect) on checkout.html |

Test before going live with Razorpay **test** keys (`rzp_test_…`). The checkout then shows a "Test mode" banner.

## Local test gateway

`PAYMENT_PROVIDER=test` + `PAYMENT_TEST_SECRET` (32+ random characters). It is refused when `NODE_ENV=production` or
`APP_ENV` is staging/production. Its page (served by the API, red TEST banner) offers: success, late webhook (15 s),
lost webhook (reconciliation verifies it), pending (authorised), failure and cancel. It signs its webhooks like a real
gateway, and the API verifies them the same way. `PAYMENT_PROVIDER=none` (the default) switches online payment off:
Buy Now is hidden and students see Enroll Now.

## What is stored

Orders (amounts in paise, course title and code frozen at purchase), payment attempts (provider IDs, status, method
family only), webhook events (allow-listed summary + body hash), refunds, and audit rows for every step. No card
number, CVV, UPI PIN or bank detail is ever received or stored. Reasons typed by admins are refused if they contain
card-like numbers, "CVV" or "UPI PIN" (PAY-R09).

## Still open

- **OD-07 GST**: rate, inclusive or exclusive, GSTIN, invoice number series. Until then the receipt is a *payment receipt*,
  not a GST tax invoice, and no tax is added.
- **OD-12**: keep manual approval after a verified payment (default) or approve automatically (`PAYMENT_AUTO_APPROVE`).
- **OI-45 PDF**: receipts are printable from the order page; a stored PDF needs the PDF/object-storage services.
- **PAY-R10 daily settlement reconciliation**: needs Razorpay settlement reports. The 10-minute job checks orders, not settlements.
- **Instalments, fee plans, offline payments (spec 13.4)**: not built. The demo Finance page's fee-plan views remain demo-only;
  in live mode Finance + Dues shows course orders.
- The `[TEST] Checkout demo course` (code `TEST-CHECKOUT`) exists only on the local dev database for trying the flow.
  Unpublish or delete it before real use.
- The website's 33 built-in catalog courses (Offensive Ops, CEH v13, VAPT, …) were imported into the local dev database on 3 Nov (from trainer-data.js) so the live pages show them. They have **no prices**: set each in Admin → Courses before students can pay.
