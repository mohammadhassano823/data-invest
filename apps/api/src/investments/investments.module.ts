import { Module } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Injectable, Logger } from '@nestjs/common';
import { AdminInvestmentsController, InvestorInvestmentsController } from './investments.controller';
import { InvestmentsService } from './investments.service';
import { AgentModule } from '../agent/agent.module';
import { PlansModule } from '../plans/plans.module';
import { ReturnsModule } from '../returns/returns.module';

@Injectable()
export class DailyJobs {
  private readonly log = new Logger(DailyJobs.name);
  constructor(private readonly inv: InvestmentsService) {}

  /** 00:10 every day, Malaysia time. */
  @Cron('10 0 * * *', { timeZone: 'Asia/Kuala_Lumpur' })
  async maturity() {
    if (process.env.NODE_ENV === 'test') return;
    const r = await this.inv.runDaily();
    this.log.log(`Daily job: ${JSON.stringify(r)}`);
  }
}

@Module({
  imports: [PlansModule, ReturnsModule, AgentModule],
  controllers: [InvestorInvestmentsController, AdminInvestmentsController],
  providers: [InvestmentsService, DailyJobs],
  exports: [InvestmentsService],
})
export class InvestmentsModule {}
