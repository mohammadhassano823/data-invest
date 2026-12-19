import { Body, Controller, Get, HttpCode, Patch } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

class ProfileDto {
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsBoolean() notifyEmail?: boolean;
  @IsOptional() @IsBoolean() notifyPush?: boolean;
}

@Controller('investor')
@Roles('INVESTOR')
export class InvestorController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('profile')
  async profile(@CurrentUser() u: AuthUser) {
    const i = await this.prisma.investor.findUniqueOrThrow({
      where: { userId: u.id },
      include: { user: { select: { email: true, phone: true } }, agent: { select: { fullName: true } } },
    });
    return {
      fullName: i.fullName, email: i.user.email, phone: i.user.phone, country: i.country, address: i.address,
      kycStatus: i.kycStatus, notifyEmail: i.notifyEmail, notifyPush: i.notifyPush, linkedAgent: i.agent?.fullName ?? null,
    };
  }

  /** The investor may change only the address and how they are told things. Name, ID and phone are changed through support so identity checks stay valid. */
  @Patch('profile') @HttpCode(200)
  async update(@CurrentUser() u: AuthUser, @Body() d: ProfileDto) {
    await this.prisma.investor.update({ where: { userId: u.id }, data: { ...(d.address !== undefined ? { address: d.address.trim() || null } : {}), ...(d.notifyEmail !== undefined ? { notifyEmail: d.notifyEmail } : {}), ...(d.notifyPush !== undefined ? { notifyPush: d.notifyPush } : {}) } });
    return { ok: true };
  }
}
