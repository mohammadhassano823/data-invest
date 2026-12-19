import { Module } from '@nestjs/common';
import { AdminInvestmentsController, InvestorInvestmentsController } from './investments.controller';
import { InvestmentsService } from './investments.service';
import { AgentModule } from '../agent/agent.module';
import { PlansModule } from '../plans/plans.module';
import { ReturnsModule } from '../returns/returns.module';

@Module({
  imports: [PlansModule, ReturnsModule, AgentModule],
  controllers: [InvestorInvestmentsController, AdminInvestmentsController],
  providers: [InvestmentsService],
  exports: [InvestmentsService],
})
export class InvestmentsModule {}
