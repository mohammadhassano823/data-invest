import { Module } from '@nestjs/common';
import { AdminBusinessController, PublicBusinessController } from './business.controller';
import { BusinessService } from './business.service';

@Module({ controllers: [AdminBusinessController, PublicBusinessController], providers: [BusinessService], exports: [BusinessService] })
export class BusinessModule {}
