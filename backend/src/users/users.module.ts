import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from './entities/user.entity';
import { FollowEntity } from './entities/follow.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { UploadsModule } from '../image-storage/uploads.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, FollowEntity, PostEntity]),
    NotificationsModule,
    UploadsModule,
  ],
  providers: [UsersService],
  controllers: [UsersController],
  exports: [UsersService],
})
export class UsersModule {}
