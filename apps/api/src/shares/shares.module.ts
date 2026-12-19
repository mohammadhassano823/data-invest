import { Module } from '@nestjs/common';
import { ShareDocsService } from './share-docs.service';
import { AdminSharesController, InvestorSharesController, PublicSharesController } from './shares.controller';
import { DividendsService } from './dividends.service';
import { SharesService } from './shares.service';

@Module({ controllers: [InvestorSharesController, AdminSharesController, PublicSharesController], providers: [SharesService, DividendsService, ShareDocsService], exports: [SharesService] })
export class SharesModule {}
