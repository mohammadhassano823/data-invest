import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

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
      kycStatus: i.kycStatus, linkedAgent: i.agent?.fullName ?? null,
    };
  }
}
