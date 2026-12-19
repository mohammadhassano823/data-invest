import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuthGuard } from './common/guards/auth.guard';
import { SecurityModule } from './security/security.module';
import { SupportModule } from './support/support.module';
import { AgentModule } from './agent/agent.module';
import { AuditController } from './admin/audit.controller';
import { InvestorController } from './investor/investor.controller';
import { StorageModule } from './storage/storage.module';
import { LedgerModule } from './ledger/ledger.module';
import { PlansModule } from './plans/plans.module';
import { WalletModule } from './wallet/wallet.module';
import { InvestmentsModule } from './investments/investments.module';
import { ReturnsModule } from './returns/returns.module';
import { KycModule } from './kyc/kyc.module';
import { WithdrawalsModule } from './withdrawals/withdrawals.module';
import { SharesModule } from './shares/shares.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { ContentModule } from './content/content.module';
import { BusinessModule } from './business/business.module';
import { JobsModule } from './jobs/jobs.module';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    CommonModule,
    StorageModule,
    LedgerModule,
    PlansModule,
    WalletModule,
    InvestmentsModule,
    ReturnsModule,
    KycModule,
    WithdrawalsModule,
    SharesModule,
    PortfolioModule,
    AgentModule,
    SecurityModule,
    SupportModule,
    ContentModule,
    JobsModule, BusinessModule,
    JwtModule.register({}),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 120 }],
      skipIf: () => process.env.THROTTLE_OFF === '1', // only tests switch this on
    }),
  ],
  controllers: [AuthController, HealthController, AuditController, InvestorController],
  providers: [
    AuthService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
