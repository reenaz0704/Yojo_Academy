import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { CurrentSession, Public, RequirePermission, Roles } from '../common/decorators/auth.decorators';
import { Errors } from '../common/errors/app-error';
import type { AppRequest } from '../common/http/request-context';
import { metaOf } from '../identity/http';
import {
  ADVERT_MAX_BYTES,
  ADVERT_PLACEMENTS,
  AdvertsService,
  type AdvertImage,
  type AdvertInput,
} from './adverts.service';
import type { Actor } from './submissions.service';

type Session = NonNullable<AppRequest['session']>;
const actorOf = (s: Session, req: AppRequest): Actor => ({ userId: s.userId, ...metaOf(req) });

/** Multipart form fields arrive as text; they are checked here and converted in toInput(). */
export class AdvertFormDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) caption?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) linkUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) linkLabel?: string;
  @ApiPropertyOptional({ enum: ADVERT_PLACEMENTS }) @IsOptional() @IsIn(ADVERT_PLACEMENTS)
  placement?: (typeof ADVERT_PLACEMENTS)[number];
  @ApiPropertyOptional() @IsOptional() @IsIn(['true', 'false']) active?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^-?\d{1,4}$/) sortOrder?: string;
  @ApiPropertyOptional({ description: 'ISO date-time, or empty to clear' })
  @IsOptional()
  @Matches(/^$|^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/)
  startsAt?: string;
  @ApiPropertyOptional({ description: 'ISO date-time, or empty to clear' })
  @IsOptional()
  @Matches(/^$|^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/)
  endsAt?: string;
}

const when = (v: string | undefined) => {
  if (v === undefined) return undefined;
  if (v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw Errors.validation('Use a real date.', 'startsAt');
  return d;
};
function toInput(d: AdvertFormDto): AdvertInput {
  return {
    ...(d.title !== undefined ? { title: d.title } : {}),
    ...(d.caption !== undefined ? { caption: d.caption } : {}),
    ...(d.linkUrl !== undefined ? { linkUrl: d.linkUrl } : {}),
    ...(d.linkLabel !== undefined ? { linkLabel: d.linkLabel } : {}),
    ...(d.placement !== undefined ? { placement: d.placement } : {}),
    ...(d.active !== undefined ? { active: d.active === 'true' } : {}),
    ...(d.sortOrder !== undefined ? { sortOrder: Number(d.sortOrder) } : {}),
    ...(d.startsAt !== undefined ? { startsAt: when(d.startsAt) } : {}),
    ...(d.endsAt !== undefined ? { endsAt: when(d.endsAt) } : {}),
  };
}

const upload = () =>
  UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: ADVERT_MAX_BYTES, files: 1, fields: 12, fieldSize: 1024 },
      defParamCharset: 'utf8',
    }),
  );

/** Public website: live adverts (side-margin posters and the opening pop-up) and uploaded poster images. */
@ApiTags('public website')
@Controller('public/adverts')
export class PublicAdvertsController {
  constructor(private readonly adverts: AdvertsService) {}

  @Get()
  @Public()
  live() {
    return this.adverts.live();
  }

  @Get(':id/image')
  @Public()
  async image(@Param('id', new ParseUUIDPipe()) id: string, @Res({ passthrough: true }) res: Response) {
    const img = await this.adverts.image(id);
    res.set({
      'Content-Type': img.mime,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-site',
      'Content-Disposition': 'inline',
    });
    return new StreamableFile(img.data);
  }
}

/** Admin → Adverts. Permission `website.content`. */
@ApiTags('admin: website adverts')
@Controller('admin/adverts')
@Roles('admin')
export class AdminAdvertsController {
  constructor(private readonly adverts: AdvertsService) {}

  @Get()
  @RequirePermission('website.content')
  list() {
    return this.adverts.list();
  }

  @Post()
  @RequirePermission('website.content', 'Y')
  @ApiConsumes('multipart/form-data')
  @upload()
  create(
    @UploadedFile() file: AdvertImage | undefined,
    @Body() dto: AdvertFormDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    return this.adverts.create(toInput(dto), file, actorOf(s, req));
  }

  /** Multipart too, so the poster can be replaced with the other fields; leave the image out to keep the current one. */
  @Patch(':id')
  @RequirePermission('website.content', 'Y')
  @ApiConsumes('multipart/form-data')
  @upload()
  patch(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: AdvertImage | undefined,
    @Body() dto: AdvertFormDto,
    @CurrentSession() s: Session,
    @Req() req: AppRequest,
  ) {
    return this.adverts.patch(id, toInput(dto), file, actorOf(s, req));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('website.content', 'Y')
  async remove(@Param('id', new ParseUUIDPipe()) id: string, @CurrentSession() s: Session, @Req() req: AppRequest) {
    await this.adverts.remove(id, actorOf(s, req));
  }
}
