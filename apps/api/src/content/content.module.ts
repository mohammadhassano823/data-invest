import { Module } from '@nestjs/common';
import { AdminContentController, MeContentController, PublicContentController } from './content.controller';
import { ContentService } from './content.service';
import { StatsService } from './stats.service';

@Module({
  controllers: [PublicContentController, MeContentController, AdminContentController],
  providers: [ContentService, StatsService],
  exports: [ContentService],
})
export class ContentModule {}
