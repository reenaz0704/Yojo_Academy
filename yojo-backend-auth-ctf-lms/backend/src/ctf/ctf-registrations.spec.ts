import type { AppConfig } from '../config/config.schema';
import { CtfRegistrationsService } from './ctf-registrations';

const SECRET = 'x'.repeat(40);
const make = (o: Partial<AppConfig> = {}) =>
  new CtfRegistrationsService({ CTF_API_URL: 'https://ctf.example.test', CTF_SYNC_SECRET: SECRET, ...o } as AppConfig);

describe('CtfRegistrationsService', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  beforeEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());

  it('reads the list with the shared secret', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ event: 'E', items: [{ id: 1 }] })));
    await expect(make().list()).resolves.toEqual({ event: 'E', items: [{ id: 1 }] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://ctf.example.test/api/integration/registrations');
    expect(init?.headers).toEqual({ Authorization: `Bearer ${SECRET}` });
  });
  it('does not call out when not configured', async () => {
    await expect(make({ CTF_SYNC_SECRET: undefined }).list()).rejects.toMatchObject({ code: 'CTF_NOT_CONNECTED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('hides the reason when the CTF refuses, fails or sends something else', async () => {
    for (const r of [new Response('no', { status: 401 }), new Response('<html>'), new Response('{}')]) {
      fetchMock.mockResolvedValueOnce(r);
      await expect(make().list()).rejects.toMatchObject({ code: 'CTF_UNAVAILABLE' });
    }
    fetchMock.mockRejectedValueOnce(new Error('down'));
    await expect(make().list()).rejects.toMatchObject({ code: 'CTF_UNAVAILABLE' });
  });
});
