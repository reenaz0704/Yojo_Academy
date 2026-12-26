import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppConfig } from '../config/config.schema';
import { StorageService } from './storage.service';

describe('StorageService in production', () => {
  const nodeEnv = process.env.NODE_ENV;
  beforeAll(() => (process.env.NODE_ENV = 'production'));
  afterAll(() => (process.env.NODE_ENV = nodeEnv));

  it('stays off when no folder is configured', () => {
    const s = new StorageService({ APP_ENV: 'production' } as AppConfig);
    expect(s.available).toBe(false);
    expect(() => s.use()).toThrow('not connected');
  });

  it('writes, reads and removes files in the configured folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'yojo-storage-'));
    const d = new StorageService({ APP_ENV: 'production', STORAGE_LOCAL_DIR: dir } as AppConfig).use();
    await d.put('people-docs/test-file-1', Buffer.from('hello'));
    const { stream, size } = await d.open('people-docs/test-file-1');
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    expect([size, Buffer.concat(chunks).toString()]).toEqual([5, 'hello']);
    await expect(d.put('people-docs/test-file-1', Buffer.from('x'))).rejects.toThrow(); // never overwrites
    await expect(d.put('../outside-the-folder', Buffer.from('x'))).rejects.toThrow('Bad storage key');
    await d.remove('people-docs/test-file-1');
    await expect(d.open('people-docs/test-file-1')).rejects.toThrow();
  });
});
