import { Module } from '@nestjs/common';
import { AdminAdvertsController, PublicAdvertsController } from './adverts.controllers';
import { AdvertsService } from './adverts.service';
import { ContentService } from './content.service';
import {
  AdminContentController,
  AdminEventsController,
  AdminSubmissionsController,
  PublicSiteController,
} from './public-site.controllers';
import { PublicSiteNotifyModule } from './public-site-notify.module';
import { SubmissionsService } from './submissions.service';
import { SubscriptionsService } from './subscriptions.service';

/** Public website backend: forms → Admin LMS Enquiries, event reminders, managed content. */
@Module({
  imports: [PublicSiteNotifyModule],
  providers: [SubmissionsService, SubscriptionsService, ContentService, AdvertsService],
  controllers: [
    PublicSiteController,
    PublicAdvertsController,
    AdminSubmissionsController,
    AdminContentController,
    AdminEventsController,
    AdminAdvertsController,
  ],
})
export class PublicSiteModule {}
