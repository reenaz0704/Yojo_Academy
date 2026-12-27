import { Module } from '@nestjs/common';
import { CtfAuthService } from './ctf-auth.service';
import { CtfRegistrationsController, CtfRegistrationsService } from './ctf-registrations';
import { CtfController } from './ctf.controller';

@Module({
  providers: [CtfAuthService, CtfRegistrationsService],
  controllers: [CtfController, CtfRegistrationsController],
})
export class CtfModule {}
