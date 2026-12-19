import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { readCookie, RT_COOKIE } from '../common/interceptors/web-session.interceptor';
import { Throttle } from '@nestjs/throttler';
import { AllowPasswordChange, ClientIp, CurrentUser, Public, UserAgent, type AuthUser } from '../common/decorators';
import { AuthService } from './auth.service';
import {
  AgentApplyDto, ChangePasswordDto, EmailOnlyDto, ForgotPasswordDto, LoginDto, LoginOtpDto,
  RefreshDto, RegisterDto, ResendOtpDto, ResetPasswordDto, VerifyEmailDto,
} from './dto/auth.dto';

// Login, OTP and password routes are limited per minute (section 11).
const STRICT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Throttle(STRICT) @Post('register')
  register(@Body() dto: RegisterDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.register(dto, { ip, device });
  }

  @Public() @Throttle(STRICT) @Post('agent/apply')
  apply(@Body() dto: AgentApplyDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.applyAgent(dto, { ip, device });
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.verifyEmail(dto.email, dto.code, { ip, device });
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('resend-otp')
  resend(@Body() dto: ResendOtpDto) {
    return this.auth.resendOtp(dto.email, dto.purpose);
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('login')
  login(@Body() dto: LoginDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.login(dto, { ip, device });
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('login/verify-otp')
  loginOtp(@Body() dto: LoginOtpDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.loginVerifyOtp(dto.email, dto.code, { ip, device });
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('refresh')
  refresh(@Body() dto: RefreshDto, @Req() req: Request) {
    const token = dto.refreshToken ?? readCookie(req, RT_COOKIE);
    if (!token) throw new UnauthorizedException({ code: 'SESSION_ENDED', message: 'Your session has ended. Please log in again.' });
    return this.auth.refresh(token);
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('forgot-password')
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public() @Throttle(STRICT) @HttpCode(200) @Post('reset-password')
  reset(@Body() dto: ResetPasswordDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.resetPassword(dto, { ip, device });
  }

  @AllowPasswordChange() @HttpCode(200) @Post('change-password')
  change(@CurrentUser() u: AuthUser, @Body() dto: ChangePasswordDto, @ClientIp() ip: string, @UserAgent() device: string) {
    return this.auth.changePassword(u.id, u.sessionId, dto, { ip, device });
  }

  @AllowPasswordChange() @HttpCode(200) @Post('logout')
  logout(@CurrentUser() u: AuthUser) {
    return this.auth.logout(u.sessionId, u.id);
  }

  @AllowPasswordChange() @HttpCode(200) @Post('logout-all')
  logoutAll(@CurrentUser() u: AuthUser) {
    return this.auth.logoutAll(u.id);
  }

  @Get('sessions')
  sessions(@CurrentUser() u: AuthUser) {
    return this.auth.listSessions(u.id, u.sessionId);
  }

  @Delete('sessions/:id')
  revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.revokeSession(u.id, id);
  }

  @AllowPasswordChange() @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.id);
  }
}
