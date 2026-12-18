import { Module } from '@nestjs/common';
import { AdminWalletController, InvestorWalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({ controllers: [InvestorWalletController, AdminWalletController], providers: [WalletService], exports: [WalletService] })
export class WalletModule {}
