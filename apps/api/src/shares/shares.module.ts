import { Module } from '@nestjs/common';
import { AdminSharesController, InvestorSharesController } from './shares.controller';
import { DividendsService } from './dividends.service';
import { SharesService } from './shares.service';

@Module({ controllers: [InvestorSharesController, AdminSharesController], providers: [SharesService, DividendsService], exports: [SharesService] })
export class SharesModule {}
