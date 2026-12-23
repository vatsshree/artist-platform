import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID, createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { extname, join } from 'node:path';

export type MainUploadStorageMode = 'local' | 'supabase';
export type MainImageKind = 'artwork' | 'profile';

const PUBLIC_ASSET_BUCKET = 'artist-platform-assets';
const STORAGE_TIMEOUT_MS = 20_000;

@Injectable()
export class MainImageStorageService implements OnModuleInit {
  private modeValue: MainUploadStorageMode | undefined;
  private supabaseUrl: string | undefined;
  private supabaseSecretKey: string | undefined;
  private localPublicOrigin: string | undefined;

  constructor(private readonly config: ConfigService) {}

  get mode(): MainUploadStorageMode | undefined {
    return this.modeValue;
  }

  onModuleInit(): void {
    const configuredMode =
      this.config.get<string>('MAIN_UPLOAD_STORAGE')?.trim() || undefined;
    const environment = this.config.get<string>('NODE_ENV');

    if (
      configuredMode !== undefined &&
      configuredMode !== 'local' &&
      configuredMode !== 'supabase'
    ) {
      throw new InternalServerErrorException(
        'MAIN_UPLOAD_STORAGE must be either local or supabase',
      );
    }

    this.modeValue =
      configuredMode ?? (environment === 'production' ? 'supabase' : 'local');

    if (environment === 'production' && this.modeValue !== 'supabase') {
      throw new InternalServerErrorException(
        'Production image storage must use MAIN_UPLOAD_STORAGE=supabase',
      );
    }

    if (this.modeValue === 'supabase') {
      const rawUrl = this.config.get<string>('SUPABASE_URL')?.trim();
      this.supabaseSecretKey = this.config
        .get<string>('SUPABASE_SECRET_KEY')
        ?.trim();

      if (!rawUrl || !this.supabaseSecretKey) {
        throw new InternalServerErrorException(
          'Supabase image storage requires SUPABASE_URL and SUPABASE_SECRET_KEY',
        );
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        throw new InternalServerErrorException(
          'SUPABASE_URL must be a valid HTTP or HTTPS origin',
        );
      }

      if (
        (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') ||
        parsedUrl.pathname !== '/' ||
        parsedUrl.search ||
        parsedUrl.hash ||
        parsedUrl.username ||
        parsedUrl.password
      ) {
        throw new InternalServerErrorException(
          'SUPABASE_URL must be a valid HTTP or HTTPS origin',
        );
      }

      this.supabaseUrl = parsedUrl.origin;
      return;
    }

    const port = this.config.get<string>('PORT')?.trim() || '5000';
    const configuredOrigin = this.config
      .get<string>('MAIN_BACKEND_PUBLIC_URL')
      ?.trim();
    const origin = configuredOrigin || `http://localhost:${port}`;

    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new InternalServerErrorException(
        'MAIN_BACKEND_PUBLIC_URL must be a valid HTTP or HTTPS origin',
      );
    }

    if (
      (parsedOrigin.protocol !== 'http:' &&
        parsedOrigin.protocol !== 'https:') ||
      parsedOrigin.pathname !== '/' ||
      parsedOrigin.username ||
      parsedOrigin.password ||
      parsedOrigin.search ||
      parsedOrigin.hash
    ) {
      throw new InternalServerErrorException(
        'MAIN_BACKEND_PUBLIC_URL must be a valid HTTP or HTTPS origin',
      );
    }

    this.localPublicOrigin = parsedOrigin.origin;
  }

  async upload(
    file: Express.Multer.File | undefined,
    kind: MainImageKind,
  ): Promise<string> {
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw new BadRequestException('An uploaded image file is required');
    }

    this.ensureInitialized();
    const extension = this.safeExtension(file.originalname);
    const filename = `${kind}-${randomUUID()}${extension}`;

    if (this.modeValue === 'local') {
      const uploadsDirectory = join(__dirname, '..', '..', 'uploads');
      await fs.mkdir(uploadsDirectory, { recursive: true });
      await fs.writeFile(join(uploadsDirectory, filename), file.buffer, {
        flag: 'wx',
      });

      return new URL(
        `/uploads/${encodeURIComponent(filename)}`,
        this.localPublicOrigin,
      ).toString();
    }

    const folder = kind === 'artwork' ? 'artwork' : 'profiles';
    const objectPath = `${folder}/${filename}`;
    await this.uploadSupabaseObject(
      objectPath,
      file.buffer,
      file.mimetype || 'application/octet-stream',
    );

    return this.publicObjectUrl(objectPath);
  }

  async ensureLegacyImage(
    filename: string,
    contents: Buffer,
    contentType: string,
  ): Promise<string> {
    this.ensureInitialized();
    if (this.modeValue !== 'supabase') {
      throw new InternalServerErrorException(
        'Legacy image migration requires MAIN_UPLOAD_STORAGE=supabase',
      );
    }

    const digest = createHash('sha256').update(contents).digest('hex');
    const extension = this.safeExtension(filename);
    const objectPath = `legacy/${digest}${extension}`;
    const publicUrl = this.publicObjectUrl(objectPath);
    const existing = await this.fetchSupabaseObject(publicUrl);

    if (existing) {
      const existingDigest = createHash('sha256')
        .update(existing)
        .digest('hex');
      if (existingDigest === digest) {
        return publicUrl;
      }
    }

    await this.uploadSupabaseObject(objectPath, contents, contentType);
    const stored = await this.fetchSupabaseObject(publicUrl);
    if (
      !stored ||
      createHash('sha256').update(stored).digest('hex') !== digest
    ) {
      throw new BadGatewayException(
        'Supabase image storage did not return the uploaded image',
      );
    }

    return publicUrl;
  }

  private ensureInitialized(): void {
    if (
      !this.modeValue ||
      (this.modeValue === 'local' && !this.localPublicOrigin) ||
      (this.modeValue === 'supabase' &&
        (!this.supabaseUrl || !this.supabaseSecretKey))
    ) {
      throw new InternalServerErrorException(
        'Image storage is not initialized',
      );
    }
  }

  private safeExtension(filename: string): string {
    const extension = extname(filename).toLowerCase();
    return /^\.[a-z0-9]{1,10}$/.test(extension) ? extension : '';
  }

  private publicObjectUrl(objectPath: string): string {
    const { url } = this.requireSupabaseConfig();
    const encodedPath = objectPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    return `${url}/storage/v1/object/public/${PUBLIC_ASSET_BUCKET}/${encodedPath}`;
  }

  private async uploadSupabaseObject(
    objectPath: string,
    contents: Buffer,
    contentType: string,
  ): Promise<void> {
    const { url, secretKey } = this.requireSupabaseConfig();
    const encodedPath = objectPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const headers = new Headers({
      'Content-Type': contentType,
      'x-upsert': 'true',
    });
    headers.set('apikey', secretKey);
    if (secretKey.startsWith('sb_secret_')) {
      headers.delete('Authorization');
    } else {
      headers.set('Authorization', `Bearer ${secretKey}`);
    }

    const response = await this.fetchSupabase(
      `${url}/storage/v1/object/${PUBLIC_ASSET_BUCKET}/${encodedPath}`,
      {
        method: 'POST',
        headers,
        body: new Uint8Array(contents),
      },
    );

    if (!response.ok) {
      throw new BadGatewayException(
        `Supabase image upload failed with status ${response.status}`,
      );
    }
  }

  private requireSupabaseConfig(): { url: string; secretKey: string } {
    const url = this.supabaseUrl;
    const secretKey = this.supabaseSecretKey;
    if (this.modeValue !== 'supabase' || !url || !secretKey) {
      throw new InternalServerErrorException(
        'Supabase image storage is not initialized',
      );
    }
    return { url, secretKey };
  }

  private async fetchSupabaseObject(
    publicUrl: string,
  ): Promise<Buffer | undefined> {
    const response = await this.fetchSupabase(publicUrl, { method: 'GET' });
    if (response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new BadGatewayException(
        `Supabase image verification failed with status ${response.status}`,
      );
    }
    return Buffer.from(await response.arrayBuffer());
  }

  private async fetchSupabase(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Supabase image storage could not be reached',
      );
    }
  }

  async delete(imageUrl: string): Promise<void> {
  this.ensureInitialized();

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw new BadRequestException('Invalid artwork image URL');
  }

  if (this.modeValue === 'supabase') {
    const prefix =
      `/storage/v1/object/public/${PUBLIC_ASSET_BUCKET}/`;

    if (
      parsedUrl.origin !== this.supabaseUrl ||
      !parsedUrl.pathname.startsWith(prefix)
    ) {
      throw new BadRequestException(
        'Artwork image is not in the configured storage bucket',
      );
    }

    const objectPath = parsedUrl.pathname
      .slice(prefix.length)
      .split('/')
      .map(decodeURIComponent)
      .join('/');

    if (
      !objectPath.startsWith('artwork/') &&
      !objectPath.startsWith('legacy/')
    ) {
      throw new BadRequestException('Invalid artwork storage path');
    }

    const { url, secretKey } = this.requireSupabaseConfig();

    const encodedPath = objectPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');

    const headers = new Headers();
    headers.set('apikey', secretKey);

    if (!secretKey.startsWith('sb_secret_')) {
      headers.set('Authorization', `Bearer ${secretKey}`);
    }

    const response = await this.fetchSupabase(
      `${url}/storage/v1/object/${PUBLIC_ASSET_BUCKET}/${encodedPath}`,
      {
        method: 'DELETE',
        headers,
      },
    );

    if (!response.ok && response.status !== 404) {
      throw new BadGatewayException(
        `Supabase image deletion failed: ${response.status}`,
      );
    }

    return;
  }

  // Local development storage
  if (
    parsedUrl.origin !== this.localPublicOrigin ||
    !parsedUrl.pathname.startsWith('/uploads/')
  ) {
    throw new BadRequestException('Invalid local artwork URL');
  }

  const filename = decodeURIComponent(
    parsedUrl.pathname.slice('/uploads/'.length),
  );

  if (
    filename.includes('/') ||
    filename.includes('\\') ||
    !filename.startsWith('artwork-')
  ) {
    throw new BadRequestException('Invalid artwork filename');
  }

  try {
    await fs.unlink(
      join(__dirname, '..', '..', 'uploads', filename),
    );
  } catch (error: any) {
    if (error.code !== 'ENOENT') throw error;
  }
}
}
