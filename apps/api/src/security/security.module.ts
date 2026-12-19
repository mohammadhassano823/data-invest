import { Module } from '@nestjs/common';
import { AccountSecurityController, StaffController } from './security.controller';

@Module({ controllers: [AccountSecurityController, StaffController] })
export class SecurityModule {}
