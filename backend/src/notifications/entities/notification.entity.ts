import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';

export enum NotificationType {
  LIKE = 'LIKE',
  COMMENT = 'COMMENT',
  FOLLOW = 'FOLLOW',
  INQUIRY = 'INQUIRY',
}

@Entity('notifications')
export class NotificationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: UserEntity;

  @Column({
    type: 'enum',
    enum: NotificationType,
    default: NotificationType.LIKE,
  })
  type!: NotificationType;

  @Column()
  message!: string;

  @Column({ default: false })
  isRead!: boolean;

  @Column({ nullable: true })
  senderUsername?: string;

  @Column({ nullable: true })
  targetUrl?: string;

  @CreateDateColumn()
  createdAt!: Date;
}
