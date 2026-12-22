import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('users')
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  username!: string;

  @Column({ unique: true })
  email!: string;

  @Column({ select: false })
  password!: string;

  @Column({ name: 'email_verified', type: 'boolean', nullable: true })
  emailVerified!: boolean | null;

  @Column({
    name: 'email_otp_hash',
    type: 'varchar',
    length: 64,
    nullable: true,
    select: false,
  })
  emailOtpHash!: string | null;

  @Column({
    name: 'email_otp_expires_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  emailOtpExpiresAt!: Date | null;

  @Column({
    name: 'email_otp_attempts',
    type: 'integer',
    default: 0,
    select: false,
  })
  emailOtpAttempts!: number;

  @Column({
    name: 'email_otp_last_sent_at',
    type: 'timestamptz',
    nullable: true,
    select: false,
  })
  emailOtpLastSentAt!: Date | null;

  @Column({ nullable: true })
  bio?: string;

  @Column({ nullable: true })
  location?: string;

  @Column({ nullable: true })
  avatarUrl?: string;

  @Column({ nullable: true })
  bannerUrl?: string;

  @Column({ default: 0 })
  followersCount!: number;

  @Column({ default: 0 })
  followingCount!: number;

  @Column({ nullable: true })
  supportLink?: string;

  @Column({ nullable: true })
  supportQrUrl?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
