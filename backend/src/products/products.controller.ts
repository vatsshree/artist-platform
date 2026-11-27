import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateInquiryDto } from './dto/create-inquiry.dto';
import { UpdateInquiryStatusDto } from './dto/update-inquiry-status.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  async createProduct(@Body() createProductDto: CreateProductDto, @Request() req: any) {
    return await this.productsService.createProduct(createProductDto, req.user.id);
  }

  @Get()
  async findAllProducts(
    @Query('category') category?: string,
    @Query('location') location?: string,
  ) {
    return await this.productsService.findAllProducts(category, location);
  }

  @Get('seller/:sellerId')
  async getProductsBySeller(@Param('sellerId') sellerId: string) {
    return await this.productsService.getProductsBySeller(sellerId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  async deleteProduct(@Param('id') id: string, @Request() req: any) {
    await this.productsService.deleteProduct(id, req.user.id);
    return { success: true };
  }

  // --- INQUIRY & ORDER ENDPOINTS ---

  @UseGuards(JwtAuthGuard)
  @Post(':id/inquire')
  async createInquiry(
    @Param('id') productId: string,
    @Body() dto: CreateInquiryDto,
    @Request() req: any,
  ) {
    return await this.productsService.createInquiry(req.user.id, productId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('inquiries/my-orders')
  async getUserInquiries(@Request() req: any) {
    return await this.productsService.getUserInquiries(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('inquiries/:id/status')
  async updateInquiryStatus(
    @Param('id') inquiryId: string,
    @Body() dto: UpdateInquiryStatusDto,
    @Request() req: any,
  ) {
    return await this.productsService.updateInquiryStatus(req.user.id, inquiryId, dto);
  }
}
