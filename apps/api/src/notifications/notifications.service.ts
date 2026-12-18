import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { NotificationType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

export interface NotifyInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  email?: boolean;
  push?: boolean;
}

/**
 * Creates the in-app notification and queues email/push deliveries.
 * A worker sends them and retries failures up to 5 times (section 10).
 * Messages never contain a full ID or bank account number.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notify(n: NotifyInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    const notification = await db.notification.create({
      data: { userId: n.userId, type: n.type, title: n.title, message: n.message, link: n.link },
    });
    const deliveries: Prisma.NotificationDeliveryCreateManyInput[] = [];
    if (n.email !== false) deliveries.push({ notificationId: notification.id, channel: 'EMAIL', nextAttemptAt: new Date() });
    if (n.push) deliveries.push({ notificationId: notification.id, channel: 'PUSH', nextAttemptAt: new Date() });
    if (deliveries.length) await db.notificationDelivery.createMany({ data: deliveries });
    return notification;
  }
}
