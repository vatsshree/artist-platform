import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LegacyImageReference,
  LegacyUploadRepository,
  LegacyImageStorage,
  LegacyUploadUrlMigrator,
} from './legacy-upload-url-migrator';

describe('LegacyUploadUrlMigrator', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'artist-upload-migration-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('previews recognized local uploads without changing references or uploading', async () => {
    const sharedUrl =
      'http://localhost:5000/uploads/artwork-1700000000000-12345.png';
    const missingUrl =
      'http://localhost:5000/uploads/profile-1700000000001-12346.jpg';
    const uuidUrl =
      'http://localhost:5000/uploads/artwork-550e8400-e29b-41d4-a716-446655440000.webp';
    await writeFile(
      join(directory, 'artwork-1700000000000-12345.png'),
      'fixture',
    );
    await writeFile(
      join(directory, 'artwork-550e8400-e29b-41d4-a716-446655440000.webp'),
      'current local fixture',
    );
    const references = [
      reference('posts', 'imageUrl', 'post-1', sharedUrl),
      reference('products', 'imageUrl', 'product-1', sharedUrl),
      reference('users', 'avatarUrl', 'user-1', missingUrl),
      reference('posts', 'imageUrl', 'post-local', uuidUrl),
      reference(
        'posts',
        'imageUrl',
        'post-remote',
        'https://images.example.com/demo.png',
      ),
      reference(
        'posts',
        'imageUrl',
        'post-not-legacy',
        'http://localhost:5000/uploads/custom.png',
      ),
    ];
    const repository = createRepository(references);
    const storage = createStorage();
    const output: string[] = [];

    const report = await new LegacyUploadUrlMigrator(
      repository,
      storage,
      directory,
      (message) => output.push(message),
    ).run(false);

    expect(report).toMatchObject({
      matchedUrls: 3,
      matchedReferences: 4,
      migratedUrls: 0,
      updatedReferences: 0,
      missingFiles: ['profile-1700000000001-12346.jpg'],
    });
    expect(storage.ensureLegacyImage).not.toHaveBeenCalled();
    expect(repository.updateReferences).not.toHaveBeenCalled();
    expect(
      output.some((message) => message.includes('No database records')),
    ).toBe(true);
  });

  it('uploads a shared post/product file once, then updates its references', async () => {
    const sharedUrl =
      'http://localhost:5000/uploads/artwork-1700000000000-12345.png';
    const sharedFilename = 'artwork-1700000000000-12345.png';
    const profileUrl =
      'http://localhost:5000/uploads/profile-1700000000001-12346.jpg';
    await writeFile(join(directory, sharedFilename), 'shared fixture');
    await writeFile(
      join(directory, 'profile-1700000000001-12346.jpg'),
      'profile fixture',
    );
    const currentReferences = [
      reference('posts', 'imageUrl', 'post-1', sharedUrl),
      reference('products', 'imageUrl', 'product-1', sharedUrl),
      reference('users', 'bannerUrl', 'user-1', profileUrl),
    ];
    const operations: string[] = [];
    const repository: LegacyUploadRepository = {
      listLegacyReferences: jest.fn(async () => currentReferences),
      updateReferences: jest.fn(async (group, oldUrl, newUrl) => {
        operations.push('update');
        for (const item of group) {
          const current = currentReferences.find(
            (candidate) =>
              candidate.id === item.id && candidate.table === item.table,
          );
          if (current?.imageUrl === oldUrl) {
            current.imageUrl = newUrl;
          }
        }
        return group.length;
      }),
    };
    const storage: LegacyImageStorage = {
      ensureLegacyImage: jest.fn(async (filename) => {
        operations.push(`verified:${filename}`);
        return `https://project.supabase.co/public/${filename}`;
      }),
    };

    const report = await new LegacyUploadUrlMigrator(
      repository,
      storage,
      directory,
      () => undefined,
    ).run(true);

    expect(storage.ensureLegacyImage).toHaveBeenCalledTimes(2);
    expect(repository.updateReferences).toHaveBeenCalledTimes(2);
    expect(repository.updateReferences).toHaveBeenNthCalledWith(
      1,
      expect.arrayContaining([
        expect.objectContaining({ table: 'posts', id: 'post-1' }),
        expect.objectContaining({ table: 'products', id: 'product-1' }),
      ]),
      sharedUrl,
      expect.any(String),
    );
    expect(operations[0]).toMatch(/^verified:/);
    expect(operations[1]).toBe('update');
    expect(
      currentReferences.every((item) => item.imageUrl.startsWith('https://')),
    ).toBe(true);
    expect(report).toMatchObject({
      matchedUrls: 2,
      matchedReferences: 3,
      migratedUrls: 2,
      updatedReferences: 3,
      missingFiles: [],
    });
  });

  it('leaves a missing local file unchanged during apply', async () => {
    const legacyUrl =
      'http://localhost:5000/uploads/artwork-1700000000000-12345.png';
    const repository = createRepository([
      reference('posts', 'imageUrl', 'post-1', legacyUrl),
    ]);
    const storage = createStorage();

    const report = await new LegacyUploadUrlMigrator(
      repository,
      storage,
      directory,
      () => undefined,
    ).run(true);

    expect(report.missingFiles).toEqual(['artwork-1700000000000-12345.png']);
    expect(storage.ensureLegacyImage).not.toHaveBeenCalled();
    expect(repository.updateReferences).not.toHaveBeenCalled();
  });
});

function reference(
  table: LegacyImageReference['table'],
  field: LegacyImageReference['field'],
  id: string,
  imageUrl: string,
): LegacyImageReference {
  return { table, field, id, imageUrl };
}

function createRepository(
  references: LegacyImageReference[],
): LegacyUploadRepository {
  return {
    listLegacyReferences: jest.fn().mockResolvedValue(references),
    updateReferences: jest.fn().mockResolvedValue(0),
  };
}

function createStorage(): LegacyImageStorage {
  return {
    ensureLegacyImage: jest.fn().mockResolvedValue('https://example.com/image'),
  };
}
