import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotificationEntity, NotificationType } from './entities/notification.entity';

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notificationRepository: Repository<NotificationEntity>,
  ) {}

  async createNotification(
    userId: string,
    type: NotificationType,
    message: string,
    senderUsername?: string,
    targetUrl?: string,
  ): Promise<NotificationEntity> {
    const notification = this.notificationRepository.create({
      userId,
      type,
      message,
      senderUsername,
      targetUrl,
    });
    return this.notificationRepository.save(notification);
  }

  async getUserNotifications(userId: string): Promise<NotificationEntity[]> {
    return this.notificationRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 30,
    });
  }

  async markAsRead(notificationId: string, userId: string): Promise<void> {
    await this.notificationRepository.update(
      { id: notificationId, userId },
      { isRead: true },
    );
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationRepository.update(
      { userId, isRead: false },
      { isRead: true },
    );
  }

  async clearAllNotifications(userId: string): Promise<void> {
    await this.notificationRepository.delete({ userId });
  }
}
