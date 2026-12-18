import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

@Controller('agent')
@Roles('AGENT')
export class AgentController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('profile')
  async profile(@CurrentUser() u: AuthUser) {
    const a = await this.prisma.agent.findUniqueOrThrow({
      where: { userId: u.id },
      include: { user: { select: { email: true, phone: true } } },
    });
    // The referral code works only after approval.
    return {
      fullName: a.fullName, email: a.user.email, phone: a.user.phone, status: a.status,
      referralCode: a.status === 'APPROVED' ? a.referralCode : null,
    };
  }
}
