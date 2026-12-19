import { Module } from '@nestjs/common';
import { AdminPortfolioController } from './admin-portfolio.controller';
import { LossService } from './loss.service';
import { InvestorPortfolioController, NotificationsController } from './portfolio.controller';
import { PortfolioService } from './portfolio.service';
import { StatementService } from './statement.service';

@Module({
  controllers: [InvestorPortfolioController, AdminPortfolioController, NotificationsController],
  providers: [PortfolioService, LossService, StatementService],
  exports: [PortfolioService, StatementService],
})
export class PortfolioModule {}
