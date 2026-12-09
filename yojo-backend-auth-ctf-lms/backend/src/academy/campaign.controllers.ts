import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentSession, Roles } from '../common/decorators/auth.decorators';
import { RateLimitService } from '../common/guards/rate-limit.service';
import type { AppRequest } from '../common/http/request-context';
import { metaOf } from '../identity/http';
import { CampaignSeenDto } from './academy.dto';
import { CampaignService } from './campaign.service';

type Session = NonNullable<AppRequest['session']>;

/** City campaign and lab XP for the signed-in student. Identity comes from the session; the client never sends points. */
@ApiTags('student: campaign')
@Controller('student')
@Roles('student')
export class StudentCampaignController {
  constructor(
    private readonly campaign: CampaignService,
    private readonly rate: RateLimitService,
  ) {}

  /** City bars, the current city, bonuses, clearance and what was already shown. Read only. */
  @Get('campaign')
  state(@CurrentSession() s: Session) {
    return this.campaign.state(s.userId);
  }

  /** Pulls this student's lab results from the lab service, pays new lab XP and city bonuses once, returns the campaign. */
  @Post('campaign/sync')
  @HttpCode(200)
  async sync(@CurrentSession() s: Session, @Req() req: AppRequest) {
    await this.rate.hitClass('campaign_sync_user', s.userId);
    return this.campaign.sync(s.userId, metaOf(req));
  }

  /** Records which celebrations (travel scene, clearance promotion, field ops) were shown. */
  @Put('campaign/seen')
  @HttpCode(200)
  seen(@Body() dto: CampaignSeenDto, @CurrentSession() s: Session) {
    return this.campaign.markSeen(s.userId, dto);
  }
}
