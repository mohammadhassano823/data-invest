import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const lower = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

const PHONE = /^\+?[0-9]{8,15}$/;
const normalizePhone = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s\-()]/g, '') : value));

export class RegisterDto {
  @trim() @IsString() @Length(2, 120) fullName!: string;
  @lower() @IsEmail() @MaxLength(254) email!: string;
  @normalizePhone() @Matches(PHONE, { message: 'Enter a valid phone number, for example +60123456789.' }) phone!: string;
  @trim() @IsString() @Length(2, 2, { message: 'Country must be a 2-letter code, for example MY.' }) country!: string;
  @IsString() @MaxLength(128) password!: string;
  @IsString() confirmPassword!: string;
  @IsOptional() @trim() @IsString() @MaxLength(32) referralCode?: string;
  @IsOptional() @IsBoolean() noAgent?: boolean;
  @IsBoolean() acceptTerms!: boolean;
  @IsBoolean() acceptPrivacy!: boolean;
  @IsBoolean() acceptRisk!: boolean;
}

export class AgentApplyDto {
  @trim() @IsString() @Length(2, 120) fullName!: string;
  @lower() @IsEmail() @MaxLength(254) email!: string;
  @normalizePhone() @Matches(PHONE, { message: 'Enter a valid phone number, for example +60123456789.' }) phone!: string;
  @trim() @IsString() @Length(2, 2) country!: string;
  @IsString() @MaxLength(128) password!: string;
  @IsString() confirmPassword!: string;
  @IsOptional() @trim() @IsString() @MaxLength(1000) experienceNote?: string;
  @IsOptional() @trim() @IsString() @MaxLength(160) businessName?: string;
  @IsOptional() @trim() @IsString() @MaxLength(40) ssmNumber?: string;
  @IsOptional() @trim() @IsString() @MaxLength(400) businessAddress?: string;
  @IsOptional() @trim() @IsString() @MaxLength(20) recruiterCode?: string;
  @IsBoolean() acceptTerms!: boolean;
}

export class VerifyEmailDto {
  @lower() @IsEmail() email!: string;
  @IsString() @Matches(/^\d{6}$/, { message: 'The code has 6 digits.' }) code!: string;
}

export class EmailOnlyDto {
  @lower() @IsEmail() email!: string;
}

export class LoginDto {
  @lower() @IsEmail() email!: string;
  @IsString() @MaxLength(128) password!: string;
  @IsOptional() @IsString() @Matches(/^\d{6}$/, { message: 'The authenticator code has 6 digits.' }) totp?: string;
}

export class LoginOtpDto {
  @lower() @IsEmail() email!: string;
  @IsString() @Matches(/^\d{6}$/) code!: string;
}

export class RefreshDto {
  @IsOptional() @IsString() @MaxLength(200) refreshToken?: string;
}

export class ForgotPasswordDto extends EmailOnlyDto {}

export class ResetPasswordDto {
  @lower() @IsEmail() email!: string;
  @IsString() @Matches(/^\d{6}$/) code!: string;
  @IsString() @MaxLength(128) newPassword!: string;
  @IsString() confirmPassword!: string;
  /** Only for staff accounts that use an authenticator app: they need it as well as the email code. */
  @IsOptional() @IsString() @MaxLength(20) totp?: string;
}

export class ChangePasswordDto {
  @IsString() @MaxLength(128) currentPassword!: string;
  @IsString() @MaxLength(128) newPassword!: string;
  @IsString() confirmPassword!: string;
}

export class ResendOtpDto {
  @lower() @IsEmail() email!: string;
  @IsIn(['EMAIL_VERIFY', 'LOGIN']) purpose!: 'EMAIL_VERIFY' | 'LOGIN';
}
