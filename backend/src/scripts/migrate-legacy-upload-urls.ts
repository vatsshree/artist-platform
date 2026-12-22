import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import dataSource from '../database/data-source';
import { LegacyUploadUrlMigrator } from '../image-storage/legacy-upload-url-migrator';
import { MainImageStorageService } from '../image-storage/main-image-storage.service';
import { TypeOrmLegacyUploadRepository } from '../image-storage/typeorm-legacy-upload.repository';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const unexpectedArgs = args.filter(
    (argument) => argument !== '--apply' && argument !== '--dry-run',
  );
  if (
    unexpectedArgs.length ||
    (args.includes('--apply') && args.includes('--dry-run'))
  ) {
    throw new Error(
      'Use no arguments or --dry-run to preview; use --apply to migrate.',
    );
  }

  const apply = args.includes('--apply');
  let storage: MainImageStorageService | undefined;

  if (apply) {
    storage = new MainImageStorageService(new ConfigService());
    storage.onModuleInit();
    if (storage.mode !== 'supabase') {
      throw new Error(
        'Applying the legacy image migration requires MAIN_UPLOAD_STORAGE=supabase.',
      );
    }
  }

  try {
    await dataSource.initialize();
    const repository = new TypeOrmLegacyUploadRepository(dataSource);
    const migrator = new LegacyUploadUrlMigrator(repository, storage);
    const report = await migrator.run(apply);

    console.log(
      `Finished: ${report.migratedUrls} URL(s) migrated, ${report.updatedReferences} reference(s) updated, ${report.missingFiles.length} local file(s) missing.`,
    );
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Legacy image migration failed',
  );
  process.exitCode = 1;
});
