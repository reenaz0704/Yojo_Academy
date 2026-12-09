import { Global, Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { PublicStatusController } from './public-status.controller';

/** SettingsService on its own (no HTTP controllers): the worker reads settings without the identity module. */
@Global()
@Module({
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsCoreModule {}

@Module({
  imports: [SettingsCoreModule],
  controllers: [SettingsController, PublicStatusController],
})
export class SettingsModule {}
