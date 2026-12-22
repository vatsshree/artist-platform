import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { UserEntity } from '../users/entities/user.entity';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [UserEntity],
  migrations: [join(__dirname, 'migrations/*{.js,.ts}')],
  migrationsTableName: 'typeorm_migrations',
  migrationsRun: false,
  synchronize: false,
  ssl: { rejectUnauthorized: false },
});
