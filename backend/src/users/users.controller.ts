import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MainImageStorageService } from '../image-storage/main-image-storage.service';

@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly imageStorage: MainImageStorageService,
  ) {}

  @Get('profile')
  async getProfile(@Query('username') username: string) {
    return this.usersService.getProfile(username);
  }

  @Get(':id/followers')
  async getFollowers(@Param('id') id: string) {
    return this.usersService.getFollowers(id);
  }

  @Get(':id/following')
  async getFollowing(@Param('id') id: string) {
    return this.usersService.getFollowing(id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(@UploadedFile() file: Express.Multer.File | undefined) {
    const imageUrl = await this.imageStorage.upload(file, 'profile');
    return { imageUrl };
  }

  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  async updateProfile(
    @Body() updateData: { bio?: string; location?: string; avatarUrl?: string; bannerUrl?: string },
    @Request() req: any,
  ) {
    return this.usersService.updateProfile(req.user.id, updateData);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/follow')
  async toggleFollow(@Param('id') id: string, @Request() req: any) {
    return this.usersService.toggleFollow(req.user.id, id);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id/is-following')
  async checkFollowing(@Param('id') id: string, @Request() req: any) {
    return this.usersService.checkIsFollowing(req.user.id, id);
  }
}
