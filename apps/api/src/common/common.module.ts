import { Global, Module } from '@nestjs/common';
import { AuditService } from './services/audit.service';
import { CryptoService } from './services/crypto.service';
import { MailService } from './services/mail.service';
import { OtpService } from './services/otp.service';
import { RealMoneyService } from './services/real-money.service';
import { AccessService } from './services/access.service';
import { ReferenceService } from './services/reference.service';
import { FourEyesService } from './services/four-eyes.service';
import { TotpService } from './services/totp.service';
import { SettingsService } from './services/settings.service';
import { IdempotencyInterceptor } from './interceptors/idempotency.interceptor';
import { NotificationsService } from '../notifications/notifications.service';

const providers = [
  AccessService, AuditService, CryptoService, MailService, OtpService, RealMoneyService,
  ReferenceService, SettingsService, TotpService, FourEyesService, IdempotencyInterceptor, NotificationsService,
];

@Global()
@Module({ providers, exports: providers })
export class CommonModule {}
