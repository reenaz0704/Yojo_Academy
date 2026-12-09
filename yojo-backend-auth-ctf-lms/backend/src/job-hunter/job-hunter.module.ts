import { Controller, HttpCode, Module, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Public, RateLimit, SkipCsrf } from '../common/decorators/auth.decorators';
import { AppError } from '../common/errors/app-error';
import { JobMatchService } from './job-match.service';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

/** Website Job Hunter: POST /public/job-matches with a resume file (field "resume"). Nothing is stored. */
@ApiTags('public: job hunter')
@Controller('public')
export class JobMatchController {
  constructor(private readonly jobs: JobMatchService) {}

  @Post('job-matches')
  @Public()
  @SkipCsrf() // anonymous upload; it uses no account authority and stores nothing
  @RateLimit('job_match_ip')
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('resume', { limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 2 } }))
  async match(@UploadedFile() file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined) {
    if (!file || !file.buffer?.length) throw new AppError(400, 'RESUME_MISSING', 'Choose a PDF or DOCX resume to upload.');
    const text = await this.jobs.textOf(file);
    return this.jobs.match(text);
  }
}

@Module({ controllers: [JobMatchController], providers: [JobMatchService] })
export class JobHunterModule {}
