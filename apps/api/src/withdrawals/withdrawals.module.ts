import { Module } from '@nestjs/common';
import { AdminWithdrawalsController, InvestorWithdrawalsController } from './withdrawals.controller';
import { WithdrawalsService } from './withdrawals.service';

@Module({ controllers: [InvestorWithdrawalsController, AdminWithdrawalsController], providers: [WithdrawalsService] })
export class WithdrawalsModule {}
