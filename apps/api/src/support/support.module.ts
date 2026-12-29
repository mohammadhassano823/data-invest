import { AgentModule } from '../agent/agent.module';
import { Module } from '@nestjs/common';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { AdminSupportController, SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({ imports: [PortfolioModule, AgentModule], controllers: [SupportController, AdminSupportController], providers: [SupportService] })
export class SupportModule {}
