import { Module } from '@nestjs/common';
import { AdminKycController, InvestorKycController } from './kyc.controller';
import { KycService } from './kyc.service';

@Module({ controllers: [InvestorKycController, AdminKycController], providers: [KycService], exports: [KycService] })
export class KycModule {}
