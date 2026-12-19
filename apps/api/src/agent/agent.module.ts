import { Module } from '@nestjs/common';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { AdminAgentController, AgentController } from './agent.controller';
import { AgentService } from './agent.service';
import { CommissionService } from './commission.service';

@Module({
  imports: [PortfolioModule],
  controllers: [AdminAgentController, AgentController],
  providers: [AgentService, CommissionService],
  exports: [CommissionService, AgentService],
})
export class AgentModule {}
