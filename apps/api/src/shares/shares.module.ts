import { Module } from '@nestjs/common';
import { AdminSharesController, InvestorSharesController } from './shares.controller';
import { SharesService } from './shares.service';

@Module({ controllers: [InvestorSharesController, AdminSharesController], providers: [SharesService], exports: [SharesService] })
export class SharesModule {}
