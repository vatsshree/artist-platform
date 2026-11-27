import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductEntity } from './entities/product.entity';
import { InquiryEntity, InquiryStatus } from './entities/inquiry.entity';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { UpdateInquiryStatusDto } from './dto/update-inquiry-status.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/entities/notification.entity';

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,

    @InjectRepository(InquiryEntity)
    private readonly inquiryRepository: Repository<InquiryEntity>,

    private readonly notificationsService: NotificationsService,
  ) {}

  async createProduct(createProductDto: CreateProductDto, sellerId: string): Promise<ProductEntity> {
    // Duplicate check: ensure artwork is not already listed for sale by this seller
    const existing = await this.productRepository.findOne({
      where: { sellerId, imageUrl: createProductDto.imageUrl },
    });
    if (existing) {
      throw new BadRequestException('This artwork is already listed for sale in your shop!');
    }

    const product = this.productRepository.create({
      ...createProductDto,
      sellerId,
    });
    const saved = await this.productRepository.save(product);
    return (await this.productRepository.findOne({
      where: { id: saved.id },
      relations: { seller: true },
    })) as ProductEntity;
  }

  async findAllProducts(category?: string, locationQuery?: string): Promise<ProductEntity[]> {
    const query = this.productRepository.createQueryBuilder('product')
      .leftJoinAndSelect('product.seller', 'seller')
      .orderBy('product.createdAt', 'DESC');

    if (category && category !== 'All') {
      query.andWhere('product.category = :category', { category });
    }

    if (locationQuery && locationQuery.trim()) {
      query.andWhere('LOWER(seller.location) LIKE LOWER(:loc)', { loc: `%${locationQuery.trim()}%` });
    }

    return await query.getMany();
  }

  async getProductsBySeller(sellerId: string): Promise<ProductEntity[]> {
    return await this.productRepository.find({
      where: { sellerId },
      relations: { seller: true },
      order: { createdAt: 'DESC' },
    });
  }

  async deleteProduct(productId: string, sellerId: string): Promise<void> {
    const product = await this.productRepository.findOne({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (product.sellerId !== sellerId) {
      throw new ForbiddenException('You can only remove your own product listings');
    }
    await this.productRepository.remove(product);
  }

  // --- INQUIRY & ORDER LIFECYCLE METHODS ---

  async createInquiry(buyerId: string, productId: string, dto: CreateInquiryDto): Promise<InquiryEntity> {
    const product = await this.productRepository.findOne({
      where: { id: productId },
      relations: { seller: true },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.sellerId === buyerId) {
      throw new BadRequestException('You cannot purchase your own product listing');
    }

    if (product.stock <= 0) {
      throw new BadRequestException('This print is currently out of stock!');
    }

    // Decrement stock and increment orders count
    product.stock = Math.max(0, product.stock - 1);
    product.ordersCount = (product.ordersCount || 0) + 1;
    await this.productRepository.save(product);

    const inquiry = this.inquiryRepository.create({
      productId,
      productTitle: product.title,
      productPrice: product.price,
      productImageUrl: product.imageUrl,
      sellerId: product.sellerId,
      buyerId,
      buyerEmail: dto.buyerEmail,
      shippingLocation: dto.shippingLocation,
      extraRequirements: dto.extraRequirements,
      paymentMethod: dto.paymentMethod || 'COD',
      status: InquiryStatus.PENDING,
    });

    const savedInquiry = await this.inquiryRepository.save(inquiry);

    // Trigger Notification Bell alert to seller
    await this.notificationsService.createNotification(
      product.sellerId,
      NotificationType.INQUIRY,
      `📥 New Print Inquiry for "${product.title}" (${dto.paymentMethod || 'COD'}). Location: ${dto.shippingLocation}.`,
      dto.buyerEmail,
      `/marketplace?tab=sales`,
    );

    return (await this.inquiryRepository.findOne({
      where: { id: savedInquiry.id },
      relations: { product: true, seller: true, buyer: true },
    })) as InquiryEntity;
  }

  async getUserInquiries(userId: string): Promise<{ sales: InquiryEntity[]; purchases: InquiryEntity[] }> {
    const sales = await this.inquiryRepository.find({
      where: { sellerId: userId },
      relations: { product: true, seller: true, buyer: true },
      order: { createdAt: 'DESC' },
    });

    const purchases = await this.inquiryRepository.find({
      where: { buyerId: userId },
      relations: { product: true, seller: true, buyer: true },
      order: { createdAt: 'DESC' },
    });

    return { sales, purchases };
  }

  async updateInquiryStatus(
    userId: string,
    inquiryId: string,
    dto: UpdateInquiryStatusDto,
  ): Promise<InquiryEntity> {
    const inquiry = await this.inquiryRepository.findOne({
      where: { id: inquiryId },
      relations: { product: true, seller: true, buyer: true },
    });

    if (!inquiry) {
      throw new NotFoundException('Order inquiry not found');
    }

    // Role check: seller vs buyer permission
    const isSeller = inquiry.sellerId === userId;
    const isBuyer = inquiry.buyerId === userId;

    if (!isSeller && !isBuyer) {
      throw new ForbiddenException('You do not have permission to modify this order');
    }

    inquiry.status = dto.status;

    if (dto.courierName) inquiry.courierName = dto.courierName;
    if (dto.trackingNumber) inquiry.trackingNumber = dto.trackingNumber;

    const updated = await this.inquiryRepository.save(inquiry);

    const title = inquiry.productTitle || inquiry.product?.title || 'print';

    // Trigger status update notifications
    if (isSeller) {
      let statusMsg = `Order status updated to ${dto.status} by @${inquiry.seller.username}.`;
      if (dto.status === InquiryStatus.ACCEPTED) {
        statusMsg = `✅ @${inquiry.seller.username} ACCEPTED your print order for "${title}".`;
      } else if (dto.status === InquiryStatus.PAYMENT_RECEIVED) {
        statusMsg = `💳 Payment confirmed by @${inquiry.seller.username}! Printing has begun.`;
      } else if (dto.status === InquiryStatus.SHIPPED) {
        statusMsg = `🚚 Your print order for "${title}" has been SHIPPED via ${dto.courierName || 'Courier'} (Tracking #${dto.trackingNumber || 'N/A'})!`;
      }
      await this.notificationsService.createNotification(
        inquiry.buyerId,
        NotificationType.INQUIRY,
        statusMsg,
        inquiry.seller.username,
        `/marketplace?tab=purchases`,
      );
    } else if (isBuyer) {
      let statusMsg = `Order status updated to ${dto.status} by buyer @${inquiry.buyer.username}.`;
      if (dto.status === InquiryStatus.DELIVERED) {
        statusMsg = `📦 Buyer @${inquiry.buyer.username} marked package DELIVERED & PAID for "${title}". Click to confirm completion!`;
      } else if (dto.status === InquiryStatus.COMPLETED) {
        statusMsg = `🎉 Buyer @${inquiry.buyer.username} confirmed delivery & completed order for "${title}"!`;
      }
      await this.notificationsService.createNotification(
        inquiry.sellerId,
        NotificationType.INQUIRY,
        statusMsg,
        inquiry.buyer.username,
        `/marketplace?tab=sales`,
      );
    }

    return updated;
  }
}
