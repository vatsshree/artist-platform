import { access, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

export type LegacyImageTable = 'posts' | 'products' | 'users';
export type LegacyImageField = 'imageUrl' | 'avatarUrl' | 'bannerUrl';

export interface LegacyImageReference {
  table: LegacyImageTable;
  field: LegacyImageField;
  id: string;
  imageUrl: string;
}

export interface LegacyUploadRepository {
  listLegacyReferences(): Promise<LegacyImageReference[]>;
  updateReferences(
    references: LegacyImageReference[],
    oldUrl: string,
    newUrl: string,
  ): Promise<number>;
}

export interface LegacyImageStorage {
  ensureLegacyImage(
    filename: string,
    contents: Buffer,
    contentType: string,
  ): Promise<string>;
}

export interface LegacyUploadMigrationReport {
  matchedUrls: number;
  matchedReferences: number;
  migratedUrls: number;
  updatedReferences: number;
  missingFiles: string[];
}

interface LegacyImageGroup {
  filename: string;
  references: LegacyImageReference[];
}

const LEGACY_FILENAME =
  /^(?:artwork|profile)-(?:\d+-\d+|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\.[a-zA-Z0-9]{1,10})?$/;

export class LegacyUploadUrlMigrator {
  constructor(
    private readonly repository: LegacyUploadRepository,
    private readonly storage: LegacyImageStorage | undefined,
    private readonly uploadsDirectory: string = join(
      __dirname,
      '..',
      '..',
      'uploads',
    ),
    private readonly output: (message: string) => void = console.log,
  ) {}

  async run(apply: boolean): Promise<LegacyUploadMigrationReport> {
    const references = await this.repository.listLegacyReferences();
    const groups = this.groupReferences(references);
    const report: LegacyUploadMigrationReport = {
      matchedUrls: groups.size,
      matchedReferences: [...groups.values()].reduce(
        (total, group) => total + group.references.length,
        0,
      ),
      migratedUrls: 0,
      updatedReferences: 0,
      missingFiles: [],
    };

    this.output(
      `${apply ? 'Apply' : 'Dry run'}: found ${report.matchedUrls} recognized legacy URLs across ${report.matchedReferences} records.`,
    );

    for (const [oldUrl, group] of groups) {
      const filePath = join(this.uploadsDirectory, group.filename);
      const fileExists = await this.isRegularFile(filePath);

      if (!fileExists) {
        report.missingFiles.push(group.filename);
        this.output(
          `Missing local file; references unchanged: ${group.filename}`,
        );
        continue;
      }

      if (!apply) {
        this.output(
          `Would migrate ${group.filename} for ${group.references.length} record(s).`,
        );
        continue;
      }

      const contents = await this.readRegularFile(filePath);
      if (!contents) {
        report.missingFiles.push(group.filename);
        this.output(
          `Missing local file; references unchanged: ${group.filename}`,
        );
        continue;
      }

      if (!this.storage) {
        throw new Error(
          'Image storage is required when applying the migration',
        );
      }

      const publicUrl = await this.storage.ensureLegacyImage(
        group.filename,
        contents,
        this.contentType(group.filename),
      );
      const updatedCount = await this.repository.updateReferences(
        group.references,
        oldUrl,
        publicUrl,
      );
      report.migratedUrls += 1;
      report.updatedReferences += updatedCount;
      this.output(
        `Migrated ${group.filename}; updated ${updatedCount} of ${group.references.length} record(s).`,
      );
    }

    if (!apply) {
      this.output('No database records or storage objects were changed.');
    }

    return report;
  }

  private groupReferences(
    references: LegacyImageReference[],
  ): Map<string, LegacyImageGroup> {
    const groups = new Map<string, LegacyImageGroup>();

    for (const reference of references) {
      const filename = this.legacyFilename(reference.imageUrl);
      if (!filename) {
        continue;
      }

      const group = groups.get(reference.imageUrl);
      if (group) {
        group.references.push(reference);
      } else {
        groups.set(reference.imageUrl, {
          filename,
          references: [reference],
        });
      }
    }

    return groups;
  }

  private legacyFilename(imageUrl: string): string | undefined {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(imageUrl);
    } catch {
      return undefined;
    }

    if (
      parsedUrl.origin !== 'http://localhost:5000' ||
      parsedUrl.username ||
      parsedUrl.password ||
      parsedUrl.search ||
      parsedUrl.hash
    ) {
      return undefined;
    }

    const pathSegments = parsedUrl.pathname.split('/');
    if (
      pathSegments.length !== 3 ||
      pathSegments[1] !== 'uploads' ||
      !pathSegments[2]
    ) {
      return undefined;
    }

    let filename: string;
    try {
      filename = decodeURIComponent(pathSegments[2]);
    } catch {
      return undefined;
    }

    return LEGACY_FILENAME.test(filename) ? filename : undefined;
  }

  private async isRegularFile(filePath: string): Promise<boolean> {
    try {
      await access(filePath);
      return (await stat(filePath)).isFile();
    } catch (error) {
      if (this.isMissingFileError(error)) {
        return false;
      }
      throw error;
    }
  }

  private async readRegularFile(filePath: string): Promise<Buffer | undefined> {
    try {
      const fileStats = await stat(filePath);
      return fileStats.isFile() ? await readFile(filePath) : undefined;
    } catch (error) {
      if (this.isMissingFileError(error)) {
        return undefined;
      }
      throw error;
    }
  }

  private isMissingFileError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    );
  }

  private contentType(filename: string): string {
    const extension = filename.split('.').pop()?.toLowerCase();
    const contentTypes: Record<string, string> = {
      avif: 'image/avif',
      bmp: 'image/bmp',
      gif: 'image/gif',
      heic: 'image/heic',
      jpeg: 'image/jpeg',
      jpg: 'image/jpeg',
      png: 'image/png',
      svg: 'image/svg+xml',
      tif: 'image/tiff',
      tiff: 'image/tiff',
      webp: 'image/webp',
    };
    return extension
      ? contentTypes[extension] || 'application/octet-stream'
      : 'application/octet-stream';
  }
}
