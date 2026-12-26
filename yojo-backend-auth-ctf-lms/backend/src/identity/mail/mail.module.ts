import { Global, Module } from '@nestjs/common';
import { APP_CONFIG } from '../../config/config.module';
import type { AppConfig } from '../../config/config.schema';
import { DevMailAdapter, DisabledMailAdapter } from './dev-mail.adapter';
import { MAIL_PORT } from './mail.port';
import { SmtpMailAdapter } from './smtp.adapter';
import { ZeptoMailAdapter } from './zeptomail.adapter';

/** The mail port on its own, so the API and the worker (outbox notifications) share one provider. */
@Global()
@Module({
  providers: [
    {
      provide: MAIL_PORT,
      inject: [APP_CONFIG],
      useFactory: (cfg: AppConfig) =>
        cfg.MAIL_DRIVER === 'zeptomail'
          ? new ZeptoMailAdapter(cfg.ZEPTOMAIL_API_URL, cfg.ZEPTOMAIL_TOKEN ?? '', cfg.MAIL_FROM)
          : cfg.MAIL_DRIVER === 'smtp'
            ? new SmtpMailAdapter(
                cfg.SMTP_HOST ?? '',
                cfg.SMTP_PORT,
                cfg.SMTP_USER ?? '',
                cfg.SMTP_PASS ?? '',
                cfg.MAIL_FROM,
              )
            : cfg.MAIL_DRIVER === 'dev'
              ? new DevMailAdapter(cfg.DEV_MAIL_DIR || null)
              : new DisabledMailAdapter(),
    },
  ],
  exports: [MAIL_PORT],
})
export class MailModule {}
