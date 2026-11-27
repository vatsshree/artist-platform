import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ProductEntity } from './product.entity';
import { UserEntity } from '../../users/entities/user.entity';

export enum InquiryStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('inquiries')
export class InquiryEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ nullable: true })
  productId?: string;

  @ManyToOne(() => ProductEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'productId' })
  product?: ProductEntity;

  // Snapshot fields so unlisting a product never deletes order history!
  @Column({ nullable: true })
  productTitle?: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  productPrice?: number;

  @Column({ nullable: true })
  productImageUrl?: string;

  @Column()
  sellerId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sellerId' })
  seller!: UserEntity;

  @Column()
  buyerId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'buyerId' })
  buyer!: UserEntity;

  @Column()
  buyerEmail!: string;

  @Column()
  shippingLocation!: string;

  @Column({ nullable: true })
  extraRequirements?: string;

  @Column({ default: 'COD' })
  paymentMethod!: string;

  @Column({
    type: 'enum',
    enum: InquiryStatus,
    default: InquiryStatus.PENDING,
  })
  status!: InquiryStatus;

  @Column({ nullable: true })
  courierName?: string;

  @Column({ nullable: true })
  trackingNumber?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
