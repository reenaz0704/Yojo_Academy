import { createServer } from 'node:net';
import { SmtpMailAdapter } from './smtp.adapter';

describe('SmtpMailAdapter', () => {
  it('fails without leaking the message when the mail server cannot be reached', async () => {
    const srv = createServer((s) => s.destroy());
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const port = (srv.address() as { port: number }).port;
    const m = new SmtpMailAdapter('127.0.0.1', port, 'u@example.test', 'p', 'Yojo <u@example.test>');
    const err = await m.send({ to: 'a@example.test', template: 'otp', subject: 's', text: 'code 123456' }).catch((e: Error) => e);
    srv.close();
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).not.toContain('123456');
  });
});
