import { Module } from '@nestjs/common';
import { PortfolioModule } from '../portfolio/portfolio.module';
import { AdminSupportController, SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({ imports: [PortfolioModule], controllers: [SupportController, AdminSupportController], providers: [SupportService] })
export class SupportModule {}
