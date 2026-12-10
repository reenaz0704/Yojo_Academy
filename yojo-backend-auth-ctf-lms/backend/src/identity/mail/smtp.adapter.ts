import { Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { MailMessage, MailPort } from './mail.port';

/**
 * Mail through an ordinary mailbox over SMTP (for example the yojosolutions.com hosting mail). TLS is required:
 * port 465 uses implicit TLS, any other port must upgrade with STARTTLS. Errors never include the message body,
 * so OTPs and links do not reach logs.
 */
export class SmtpMailAdapter implements MailPort {
  private readonly log = new Logger('SmtpMail');
  private readonly tx: Transporter;
  constructor(
    host: string,
    port: number,
    user: string,
    pass: string,
    private readonly from: string,
  ) {
    this.tx = createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user, pass },
      tls: { minVersion: 'TLSv1.2', servername: host },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
      pool: true,
      maxConnections: 2,
    });
  }

  async send(msg: MailMessage): Promise<void> {
    try {
      await this.tx.sendMail({ from: this.from, to: msg.to, subject: msg.subject, text: msg.text });
    } catch (e) {
      const code =
        (e as { responseCode?: number; code?: string }).responseCode ?? (e as { code?: string }).code ?? 'error';
      this.log.error(`send ${msg.template} failed: ${code}`);
      throw new Error(`mail server answered ${code}`);
    }
  }
}
