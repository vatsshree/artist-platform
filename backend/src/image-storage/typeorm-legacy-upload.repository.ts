import { DataSource, EntityManager } from 'typeorm';
import {
  LegacyImageReference,
  LegacyUploadRepository,
} from './legacy-upload-url-migrator';

const LEGACY_UPLOAD_PATTERN = 'http://localhost:5000/uploads/%';
const LEGACY_UPLOAD_PREFIX = 'http://localhost:5000/uploads/';

export class TypeOrmLegacyUploadRepository implements LegacyUploadRepository {
  constructor(private readonly dataSource: DataSource) {}

  async listLegacyReferences(): Promise<LegacyImageReference[]> {
    const posts = (await this.dataSource.query(
      'SELECT id, "imageUrl" AS "imageUrl" FROM "posts" WHERE "imageUrl" LIKE $1',
      [LEGACY_UPLOAD_PATTERN],
    )) as Array<{ id: string; imageUrl: string }>;
    const products = (await this.dataSource.query(
      'SELECT id, "imageUrl" AS "imageUrl" FROM "products" WHERE "imageUrl" LIKE $1',
      [LEGACY_UPLOAD_PATTERN],
    )) as Array<{ id: string; imageUrl: string }>;
    const users = (await this.dataSource.query(
      `SELECT id, "avatarUrl" AS "avatarUrl", "bannerUrl" AS "bannerUrl"
       FROM "users"
       WHERE "avatarUrl" LIKE $1 OR "bannerUrl" LIKE $1`,
      [LEGACY_UPLOAD_PATTERN],
    )) as Array<{
      id: string;
      avatarUrl: string | null;
      bannerUrl: string | null;
    }>;

    const references: LegacyImageReference[] = [
      ...posts.map((row) => ({
        table: 'posts' as const,
        field: 'imageUrl' as const,
        id: row.id,
        imageUrl: row.imageUrl,
      })),
      ...products.map((row) => ({
        table: 'products' as const,
        field: 'imageUrl' as const,
        id: row.id,
        imageUrl: row.imageUrl,
      })),
    ];

    for (const row of users) {
      if (row.avatarUrl?.startsWith(LEGACY_UPLOAD_PREFIX)) {
        references.push({
          table: 'users',
          field: 'avatarUrl',
          id: row.id,
          imageUrl: row.avatarUrl,
        });
      }
      if (row.bannerUrl?.startsWith(LEGACY_UPLOAD_PREFIX)) {
        references.push({
          table: 'users',
          field: 'bannerUrl',
          id: row.id,
          imageUrl: row.bannerUrl,
        });
      }
    }

    return references;
  }

  async updateReferences(
    references: LegacyImageReference[],
    oldUrl: string,
    newUrl: string,
  ): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      let updatedCount = 0;
      for (const reference of references) {
        updatedCount += await this.updateReference(
          manager,
          reference,
          oldUrl,
          newUrl,
        );
      }
      return updatedCount;
    });
  }

  private async updateReference(
    manager: EntityManager,
    reference: LegacyImageReference,
    oldUrl: string,
    newUrl: string,
  ): Promise<number> {
    const table = reference.table;
    const column = reference.field;
    const rows = (await manager.query(
      `UPDATE "${table}" SET "${column}" = $1 WHERE id = $2 AND "${column}" = $3 RETURNING id`,
      [newUrl, reference.id, oldUrl],
    )) as Array<{ id: string }>;
    return rows.length;
  }
}
