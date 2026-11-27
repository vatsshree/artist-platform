import { IsNotEmpty, IsString } from 'class-validator';

export class CreatePostDto {
  @IsString()
  @IsNotEmpty({ message: 'Caption cannot be empty' })
  caption!: string;

  @IsString()
  @IsNotEmpty({ message: 'Image URL or file is required' })
  imageUrl!: string;
}
