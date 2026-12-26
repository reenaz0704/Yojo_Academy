import { Controller, Get, Inject, Injectable, Logger } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermission, Roles } from '../common/decorators/auth.decorators';
import { Errors } from '../common/errors/app-error';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/config.schema';

export interface CtfRegistrations {
  event: string;
  items: Record<string, unknown>[];
}

/** Registrations of the separate CTF platform, read live from its server. Nothing is copied into this database. */
@Injectable()
export class CtfRegistrationsService {
  private readonly log = new Logger('CtfRegistrations');
  constructor(@Inject(APP_CONFIG) private readonly cfg: AppConfig) {}

  async list(): Promise<CtfRegistrations> {
    const { CTF_API_URL: url, CTF_SYNC_SECRET: secret } = this.cfg;
    if (!url || !secret) throw Errors.unavailable('CTF_NOT_CONNECTED', 'The CTF is not connected to the Academy yet.');
    let status: number | string;
    try {
      const r = await fetch(new URL('/api/integration/registrations', url), {
        headers: { Authorization: `Bearer ${secret}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      status = r.status;
      if (r.ok) {
        const body = (await r.json()) as Partial<CtfRegistrations>;
        if (Array.isArray(body.items)) return { event: String(body.event ?? 'CTF'), items: body.items };
      }
    } catch (e) {
      status = e instanceof Error ? e.name : 'error';
    }
    this.log.warn(`CTF registrations not loaded: ${status}`);
    throw Errors.unavailable('CTF_UNAVAILABLE', 'The CTF server did not answer. Try again in a minute.');
  }
}

@ApiTags('admin')
@Controller('admin/ctf-registrations')
@Roles('admin')
export class CtfRegistrationsController {
  constructor(private readonly svc: CtfRegistrationsService) {}

  @Get()
  @RequirePermission('ctf')
  list() {
    return this.svc.list();
  }
}
