import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MainImageStorageService } from './main-image-storage.service';

@Module({
  imports: [ConfigModule],
  providers: [MainImageStorageService],
  exports: [MainImageStorageService],
})
export class UploadsModule {}
