import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from './entities/user.entity';
import { FollowEntity } from './entities/follow.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/entities/notification.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,

    @InjectRepository(FollowEntity)
    private readonly followRepository: Repository<FollowEntity>,

    @InjectRepository(PostEntity)
    private readonly postRepository: Repository<PostEntity>,

    private readonly notificationsService: NotificationsService,
  ) {}

  async create(userData: Partial<UserEntity>): Promise<UserEntity> {
    const user = this.userRepository.create(userData);
    return await this.userRepository.save(user);
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    return await this.userRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getOne();
  }

  async findByEmailWithPassword(email: string): Promise<UserEntity | null> {
    return await this.userRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .addSelect('user.password')
      .getOne();
  }

  async findById(id: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { id } });
  }

  async findByUsername(username: string): Promise<UserEntity | null> {
    return await this.userRepository.findOne({ where: { username } });
  }

  async getProfile(username: string): Promise<any> {
    const user = await this.findByUsername(username);
    if (!user) {
      throw new NotFoundException(`Artist @${username} not found`);
    }

    const posts = await this.postRepository.find({
      where: { authorId: user.id },
      relations: { author: true },
      order: { createdAt: 'DESC' },
    });

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      bio: user.bio || 'Digital Artist & Creative Producer',
      location: user.location || 'Global Artist',
      avatarUrl: user.avatarUrl,
      bannerUrl: user.bannerUrl,
      followersCount: user.followersCount || 0,
      followingCount: user.followingCount || 0,
      postsCount: posts.length,
      posts,
    };
  }

  async updateProfile(
    userId: string,
    updateData: { bio?: string; location?: string; avatarUrl?: string; bannerUrl?: string },
  ): Promise<UserEntity> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (updateData.bio !== undefined) user.bio = updateData.bio;
    if (updateData.location !== undefined) user.location = updateData.location;
    if (updateData.avatarUrl !== undefined) user.avatarUrl = updateData.avatarUrl;
    if (updateData.bannerUrl !== undefined) user.bannerUrl = updateData.bannerUrl;

    return await this.userRepository.save(user);
  }

  async toggleFollow(followerId: string, targetUserId: string): Promise<{ following: boolean; followersCount: number }> {
    if (followerId === targetUserId) {
      throw new BadRequestException('You cannot follow yourself');
    }

    const targetUser = await this.findById(targetUserId);
    const followerUser = await this.findById(followerId);

    if (!targetUser || !followerUser) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.followRepository.findOne({
      where: { followerId, followingId: targetUserId },
    });

    if (existing) {
      // Unfollow
      await this.followRepository.remove(existing);
      targetUser.followersCount = Math.max(0, (targetUser.followersCount || 0) - 1);
      followerUser.followingCount = Math.max(0, (followerUser.followingCount || 0) - 1);
      await this.userRepository.save([targetUser, followerUser]);
      return { following: false, followersCount: targetUser.followersCount };
    } else {
      // Follow
      const follow = this.followRepository.create({ followerId, followingId: targetUserId });
      await this.followRepository.save(follow);

      targetUser.followersCount = (targetUser.followersCount || 0) + 1;
      followerUser.followingCount = (followerUser.followingCount || 0) + 1;
      await this.userRepository.save([targetUser, followerUser]);

      // Trigger notification
      await this.notificationsService.createNotification(
        targetUserId,
        NotificationType.FOLLOW,
        `@${followerUser.username} started following your artist profile.`,
        followerUser.username,
        `/profile?username=${followerUser.username}`,
      );

      return { following: true, followersCount: targetUser.followersCount };
    }
  }

  async checkIsFollowing(followerId: string, targetUserId: string): Promise<{ isFollowing: boolean }> {
    const existing = await this.followRepository.findOne({
      where: { followerId, followingId: targetUserId },
    });
    return { isFollowing: !!existing };
  }

  async getFollowers(userId: string): Promise<UserEntity[]> {
    const follows = await this.followRepository.find({
      where: { followingId: userId },
      relations: { follower: true },
      order: { createdAt: 'DESC' },
    });
    return follows.map((f) => f.follower);
  }

  async getFollowing(userId: string): Promise<UserEntity[]> {
    const follows = await this.followRepository.find({
      where: { followerId: userId },
      relations: { following: true },
      order: { createdAt: 'DESC' },
    });
    return follows.map((f) => f.following);
  }
}
