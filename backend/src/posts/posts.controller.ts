import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
  Delete,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PostsService } from './posts.service';
import { CreatePostDto } from './dto/create-post.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MainImageStorageService } from '../image-storage/main-image-storage.service';

@Controller('posts')
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly imageStorage: MainImageStorageService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(@UploadedFile() file: Express.Multer.File | undefined) {
    const imageUrl = await this.imageStorage.upload(file, 'artwork');
    return { imageUrl };
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  async createPost(
    @Body() createPostDto: CreatePostDto,
    @Request() req: any,
  ) {
    return await this.postsService.createPost(createPostDto, req.user.id);
  }

  @Get()
  async checkAllPost() {
    return await this.postsService.checkAllPost();
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/like')
  async toggleLike(@Param('id') postId: string, @Request() req: any) {
    return await this.postsService.toggleLike(postId, req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/comment')
  async addComment(
    @Param('id') postId: string,
    @Body() createCommentDto: CreateCommentDto,
    @Request() req: any,
  ) {
    return await this.postsService.addComment(
      postId,
      createCommentDto,
      req.user.id,
    );
  }

  @Get(':id/comments')
  async getPostComments(@Param('id') postId: string) {
    return await this.postsService.getPostComments(postId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  async deletePost(@Param('id') postId: string, @Request() req: any)
  {
    return await this.postsService.deletePost(postId,req.user.id);
  }
}
