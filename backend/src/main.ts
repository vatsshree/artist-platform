import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS for Next.js frontend
  // app.enableCors();

  app.enableCors({
    origin: [
      'http://localhost:3002',
      'http://localhost:3000',
      'https://artist-platform-ashen-six.vercel.app',
      'https://artist-arena-live-frontend.vercel.app',
    ],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  // Global prefix for all API routes (e.g. /api/auth/login)
  app.setGlobalPrefix('api');

  // Enable ValidationPipe globally for DTO validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strip out properties not defined in DTO
      forbidNonWhitelisted: true, // Throw error if extra properties are sent
      transform: true, // Automatically transform payloads to DTO instances
    }),
  );

  const port = process.env.PORT ?? 5000;
  await app.listen(port);
  console.log(`🚀 Backend running on http://localhost:${port}/api`);
}
bootstrap();
