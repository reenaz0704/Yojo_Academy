import { Logger } from '@nestjs/common';
import type { MailMessage, MailPort } from './mail.port';

/** "Name <addr@x>" or "addr@x" -> { address, name }. */
export function parseFrom(from: string): { address: string; name?: string } {
  const m = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
  return m ? { address: m[2], ...(m[1] ? { name: m[1].replace(/^"|"$/g, '') } : {}) } : { address: from.trim() };
}

/**
 * Zoho ZeptoMail transactional mail (OD-11). POST {ZEPTOMAIL_API_URL} with "Authorization: Zoho-enczapikey <token>".
 * The URL depends on the ZeptoMail data centre of the account (India accounts: https://api.zeptomail.in/v1.1/email).
 * Errors never include the message body, so OTPs and links do not reach logs.
 */
export class ZeptoMailAdapter implements MailPort {
  private readonly log = new Logger('ZeptoMail');
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly from: string,
  ) {}

  async send(msg: MailMessage): Promise<void> {
    const auth = this.token.startsWith('Zoho-enczapikey') ? this.token : `Zoho-enczapikey ${this.token}`;
    const r = await fetch(this.url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify({
        from: parseFrom(this.from),
        to: [{ email_address: { address: msg.to } }],
        subject: msg.subject,
        textbody: msg.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) {
      this.log.error(`send ${msg.template} failed: HTTP ${r.status}`);
      throw new Error(`mail provider answered ${r.status}`);
    }
  }
}
