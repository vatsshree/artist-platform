import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PostEntity } from './entities/post.entity';
import { CommentEntity } from './entities/comment.entity';
import { LikeEntity } from './entities/like.entity';
import { CreatePostDto } from './dto/create-post.dto';
import { CreateCommentDto } from './dto/create-comment.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/entities/notification.entity';
import { UsersService } from '../users/users.service';
import { ProductEntity } from '../products/entities/product.entity';
import { MainImageStorageService } from '../image-storage/main-image-storage.service';

@Injectable()
export class PostsService {
  constructor(
    @InjectRepository(PostEntity)
    private readonly postRepository: Repository<PostEntity>,

    @InjectRepository(CommentEntity)
    private readonly commentRepository: Repository<CommentEntity>,

    @InjectRepository(LikeEntity)
    private readonly likeRepository: Repository<LikeEntity>,

    private readonly notificationsService: NotificationsService,
    private readonly usersService: UsersService,

    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,

    private readonly imageStorage: MainImageStorageService
  ) {}

  async createPost(createPostDto: CreatePostDto, userId: string): Promise<PostEntity> {
    const post = this.postRepository.create({
      ...createPostDto,
      authorId: userId,
    });
    const savedPost = await this.postRepository.save(post);
    return (await this.postRepository.findOne({
      where: { id: savedPost.id },
      relations: { author: true },
    })) as PostEntity;
  }

  async checkAllPost(): Promise<PostEntity[]> {
    return await this.postRepository.find({
      relations: { author: true },
      order: { createdAt: 'DESC' },
    });
  }

  async toggleLike(postId: string, userId: string): Promise<{ liked: boolean; likesCount: number }> {
    const post = await this.postRepository.findOne({
      where: { id: postId },
      relations: { author: true },
    });

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const existingLike = await this.likeRepository.findOne({
      where: { postId, userId },
    });

    if (existingLike) {
      await this.likeRepository.remove(existingLike);
      post.likesCount = Math.max(0, post.likesCount - 1);
      await this.postRepository.save(post);
      return { liked: false, likesCount: post.likesCount };
    } else {
      const like = this.likeRepository.create({ postId, userId });
      await this.likeRepository.save(like);
      post.likesCount += 1;
      await this.postRepository.save(post);

      // Trigger notification to post author if liker is not author
      if (userId !== post.authorId) {
        const likerUser = await this.usersService.findById(userId);
        const likerUsername = likerUser?.username || 'artist';
        await this.notificationsService.createNotification(
          post.authorId,
          NotificationType.LIKE,
          `❤️ @${likerUsername} liked your artwork "${post.caption?.slice(0, 25) || 'post'}".`,
          likerUsername,
          '/',
        );
      }

      return { liked: true, likesCount: post.likesCount };
    }
  }

  async addComment(postId: string, createCommentDto: CreateCommentDto, userId: string): Promise<CommentEntity> {
    const post = await this.postRepository.findOne({
      where: { id: postId },
      relations: { author: true },
    });

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const comment = this.commentRepository.create({
      ...createCommentDto,
      postId,
      authorId: userId,
    });
    const savedComment = await this.commentRepository.save(comment);

    post.commentsCount += 1;
    await this.postRepository.save(post);

    // Trigger notification to post author if commenter is not author
    if (userId !== post.authorId) {
      const commenterUser = await this.usersService.findById(userId);
      const commenterUsername = commenterUser?.username || 'artist';
      await this.notificationsService.createNotification(
        post.authorId,
        NotificationType.COMMENT,
        `💬 @${commenterUsername} commented: "${createCommentDto.content.slice(0, 30)}..."`,
        commenterUsername,
        '/',
      );
    }

    return (await this.commentRepository.findOne({
      where: { id: savedComment.id },
      relations: { author: true },
    })) as CommentEntity;
  }

  async getPostComments(postId: string): Promise<CommentEntity[]> {
    return await this.commentRepository.find({
      where: { postId },
      relations: { author: true },
      order: { createdAt: 'ASC' },
    });
  }

  //change by me
  async deletePost(postId: string, userId: string){
    const post = await this.postRepository.findOne({
      where: { id: postId },
      });

      if(!post)
      {
        throw new ForbiddenException('Atwork not found');
      }

      if(post.authorId !== userId)
      {
        throw new ForbiddenException('You are not the owner of this post');
      }

      await this.commentRepository.delete({ postId });
      await this.likeRepository.delete({ postId });

      await this.postRepository.delete({ id: postId  , authorId: userId});
      
      const imageStillUsed = await this.productRepository.exists({where: {imageUrl: post.imageUrl}});

      if(!imageStillUsed)
      {
        await this.imageStorage.delete(post.imageUrl);
      }
      
      return { success: true ,message: 'Artwork deleted successfully' };
    }

}
