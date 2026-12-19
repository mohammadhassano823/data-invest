import { Module } from '@nestjs/common';
import { ContentModule } from '../content/content.module';
import { InvestmentsModule } from '../investments/investments.module';
import { JobsService } from './jobs.service';

@Module({ imports: [ContentModule, InvestmentsModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
