import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');
const int = (def: number) => z.coerce.number().int().positive().default(def);
/** Unset and empty both mean "not configured" (an empty line in .env must not fail validation). */
const optional = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === '' ? undefined : v), t.optional());

/**
 * Every environment variable the backend reads. The process refuses to start when one is missing or malformed
 * (spec v2.0 §24.2). Secrets have no defaults; values marked [PROVISIONAL] in the spec can be overridden in settings.
 */
export const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['local', 'development', 'staging', 'production', 'test']).default('local'),
    PORT: int(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    REDIS_QUEUE_URL: z.string().url().optional(),
    // 32-byte key (base64) for AES-256-GCM field encryption of MFA secrets. Production: injected from KMS/secrets manager.
    FIELD_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64 encoded'),
    FIELD_ENCRYPTION_KEY_ID: z.string().min(1).default('local-1'),
    // HMAC key for OTP codes and tokens stored in Redis.
    OTP_HMAC_SECRET: z.string().min(32),
    PUBLIC_APP_URL: z.string().url().default('http://localhost:8000'),
    STAFF_EMAIL_DOMAINS: z.string().default('yojosolutions.com'),
    SESSION_COOKIE_SECURE: bool.default('true'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    SWAGGER_ENABLED: bool.default('false'),
    MAIL_DRIVER: z.enum(['dev', 'disabled', 'zeptomail', 'smtp']).default('dev'),
    // SMTP mailbox (MAIL_DRIVER=smtp), e.g. the hosting mail of yojosolutions.com. Port 465 = TLS, 587 = STARTTLS.
    SMTP_HOST: optional(z.string().regex(/^[a-z0-9.-]+$/i)),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
    SMTP_USER: optional(z.string().min(3)),
    SMTP_PASS: optional(z.string().min(1)),
    // Zoho ZeptoMail send-mail token (the part after "Zoho-enczapikey"); URL depends on the account's data centre.
    ZEPTOMAIL_TOKEN: optional(z.string().min(20)),
    ZEPTOMAIL_API_URL: z.string().url().default('https://api.zeptomail.in/v1.1/email'),
    MAIL_FROM: z.string().default('Yojo Cyber Academy <no-reply@example.invalid>'),
    DEV_MAIL_DIR: z.string().default('.dev-mail'),
    // Job Hunter (website Placements page): Adzuna jobs API. Both unset = demo roles only. The call budget caps live
    // calls (the owner's test key allows 25); once it is used up the Job Hunter answers with demo roles.
    ADZUNA_APP_ID: optional(z.string()),
    ADZUNA_APP_KEY: optional(z.string()),
    ADZUNA_COUNTRY: z
      .string()
      .regex(/^[a-z]{2}$/)
      .default('in'),
    JOB_API_CALL_LIMIT: z.coerce.number().int().min(0).default(25),
    GOOGLE_CLIENT_ID: optional(z.string()),
    // Team inbox that gets a short alert (reference and form only) for each new website enquiry. Unset = no alert.
    ENQUIRY_NOTIFY_EMAIL: optional(z.string().email()),
    // Lab provider for missions that run in the Python mission service. Unset = those missions report the service
    // as unavailable (no fake labs). Requests are signed with MISSION_SERVICE_SECRET (same value in mission-api).
    LAB_PROVIDER_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
    MISSION_SERVICE_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
    // Ask admins and trainers for an authenticator code at sign-in. Off (owner, 1 Jan 2027: "remove login code its for
    // everyone"): email and password only, no code anywhere, and new staff do not set up an authenticator. Set to true
    // to bring it back: people who already set one up use it again; anyone active without one first needs the
    // "authenticator reset" link from a Platform Admin.
    STAFF_LOGIN_CODES: bool.default('false'),
    // Only used while STAFF_LOGIN_CODES is on. Ask for an authenticator code again on admin actions (plans, status, orders, refunds, erase, roles, settings).
    // Off (owner, 26 Dec): the code is asked at login only. Changing a password or resetting an authenticator
    // still asks, because those change the login itself.
    ADMIN_ACTION_CODES: bool.default('false'),
    // CTF platform (ctf.yojoacademy.com): registrations shown read-only in the admin console. Unset = not connected.
    CTF_API_URL: optional(z.string().url()),
    CTF_SYNC_SECRET: optional(z.string().min(32)),
    // Payment gateway (spec chapter 13). none = online checkout is switched off (pages say so, nothing is charged);
    // razorpay = live or Razorpay test keys; test = the local test gateway (no money moves; refused in production).
    PAYMENT_PROVIDER: z.enum(['none', 'razorpay', 'test']).default('none'),
    RAZORPAY_KEY_ID: optional(z.string().regex(/^rzp_(test|live)_\w+$/, 'must look like rzp_test_… or rzp_live_…')),
    RAZORPAY_KEY_SECRET: optional(z.string().min(16)),
    RAZORPAY_WEBHOOK_SECRET: optional(z.string().min(16)),
    // HMAC key the local test gateway signs its webhooks with (any random string of 32+ characters).
    PAYMENT_TEST_SECRET: optional(z.string().min(32)),
    // OD-12: false (default) = an admin approves each verified payment before course access; true = automatic.
    PAYMENT_AUTO_APPROVE: bool.default('false'),
    // Unpaid orders expire after this many minutes (spec 13.6: 24 h).
    PAYMENT_ORDER_TTL_MIN: int(24 * 60),
    // Shown on the checkout and receipt pages for payment questions. Unset = no address is shown.
    PAYMENT_SUPPORT_EMAIL: optional(z.string().email()),
    CORS_DISABLED: bool.default('true'),
    // Extra browser origins allowed to call the API with credentials (comma list), e.g.
    // https://yojoacademy.com,https://www.yojoacademy.com. PUBLIC_APP_URL is always allowed.
    CORS_ALLOWED_ORIGINS: z.string().default(''),
    // Where uploaded course files are kept (a persistent volume in production).
    STORAGE_LOCAL_DIR: optional(z.string()),
    SESSION_IDLE_STUDENT_MIN: int(7 * 24 * 60),
    SESSION_ABSOLUTE_STUDENT_MIN: int(30 * 24 * 60),
    SESSION_IDLE_STAFF_MIN: int(30),
    SESSION_ABSOLUTE_STAFF_MIN: int(12 * 60),
  })
  .superRefine((c, ctx) => {
    if (c.PAYMENT_PROVIDER === 'razorpay')
      for (const k of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const)
        if (!c[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'required when PAYMENT_PROVIDER=razorpay' });
    if (c.PAYMENT_PROVIDER === 'test') {
      if (!c.PAYMENT_TEST_SECRET)
        ctx.addIssue({ code: 'custom', path: ['PAYMENT_TEST_SECRET'], message: 'required when PAYMENT_PROVIDER=test' });
      if (c.NODE_ENV === 'production' || c.APP_ENV === 'production' || c.APP_ENV === 'staging')
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_PROVIDER'],
          message: 'the test gateway is only for local development and tests',
        });
    }
    if (c.MAIL_DRIVER === 'smtp')
      for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'] as const)
        if (!c[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'required when MAIL_DRIVER=smtp' });
    if (c.MAIL_DRIVER === 'zeptomail' && !c.ZEPTOMAIL_TOKEN)
      ctx.addIssue({ code: 'custom', path: ['ZEPTOMAIL_TOKEN'], message: 'required when MAIL_DRIVER=zeptomail' });
    for (const o of c.CORS_ALLOWED_ORIGINS.split(',')
      .map((x) => x.trim())
      .filter(Boolean))
      if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(o))
        ctx.addIssue({ code: 'custom', path: ['CORS_ALLOWED_ORIGINS'], message: 'each entry must be a bare origin' });
    if (c.NODE_ENV === 'production') {
      if (!c.PUBLIC_APP_URL.startsWith('https://'))
        ctx.addIssue({ code: 'custom', path: ['PUBLIC_APP_URL'], message: 'must be https in production' });
      if (c.MAIL_DRIVER === 'dev')
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_DRIVER'],
          message: 'dev mail driver is not allowed in production',
        });
      if (!c.SESSION_COOKIE_SECURE)
        ctx.addIssue({ code: 'custom', path: ['SESSION_COOKIE_SECURE'], message: 'must be true in production' });
      if (c.SWAGGER_ENABLED)
        ctx.addIssue({
          code: 'custom',
          path: ['SWAGGER_ENABLED'],
          message: 'API docs must not be public in production',
        });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    // Names only: values are never printed because some are secrets.
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  return parsed.data;
}
