jest.mock('node:fs/promises', () => ({
  mkdir: jest.fn().mockResolvedValue(undefined),
  writeFile: jest.fn().mockResolvedValue(undefined),
}));

import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import { MainImageStorageService } from './main-image-storage.service';

function config(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('MainImageStorageService', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('writes locally and returns a URL for the configured backend origin', async () => {
    const mkdir = jest.mocked(fs.mkdir);
    const writeFile = jest.mocked(fs.writeFile);
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'local',
        MAIN_BACKEND_PUBLIC_URL: 'http://localhost:5100',
      }),
    );
    storage.onModuleInit();

    const imageUrl = await storage.upload(
      {
        buffer: Buffer.from('local fixture'),
        originalname: 'sample.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      'artwork',
    );

    expect(new URL(imageUrl).origin).toBe('http://localhost:5100');
    expect(new URL(imageUrl).pathname).toMatch(
      /^\/uploads\/artwork-[0-9a-f-]+\.png$/,
    );
    expect(mkdir).toHaveBeenCalledWith(expect.stringMatching(/[\\/]uploads$/), {
      recursive: true,
    });
    expect(writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]artwork-[0-9a-f-]+\.png$/),
      Buffer.from('local fixture'),
      { flag: 'wx' },
    );
  });

  it('defaults the local URL to the configured backend port without Gemini or Supabase credentials', async () => {
    const storage = new MainImageStorageService(
      config({ PORT: '5123', NODE_ENV: 'development' }),
    );
    storage.onModuleInit();

    const imageUrl = await storage.upload(
      {
        buffer: Buffer.from('local fixture'),
        originalname: 'sample.webp',
        mimetype: 'image/webp',
      } as Express.Multer.File,
      'profile',
    );

    expect(new URL(imageUrl).origin).toBe('http://localhost:5123');
  });

  it('uploads to the public main-platform bucket and returns a durable public URL', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true, status: 201 } as Response);
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'supabase',
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_SECRET_KEY: 'test-secret-key',
      }),
    );
    storage.onModuleInit();

    const imageUrl = await storage.upload(
      {
        buffer: Buffer.from('supabase fixture'),
        originalname: 'sample.jpg',
        mimetype: 'image/jpeg',
      } as Express.Multer.File,
      'artwork',
    );

    expect(imageUrl).toMatch(
      /^https:\/\/project\.supabase\.co\/storage\/v1\/object\/public\/artist-platform-assets\/artwork\/artwork-[0-9a-f-]+\.jpg$/,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    const init = fetch.mock.calls[0][1];
    const headers = new Headers(init?.headers);
    expect(init?.method).toBe('POST');
    expect(headers.get('Authorization')).toBe('Bearer test-secret-key');
    expect(headers.get('apikey')).toBe('test-secret-key');
    expect(headers.get('Content-Type')).toBe('image/jpeg');
    expect(headers.get('x-upsert')).toBe('true');
  });

  it('uses Supabase secret keys only as the apikey header', async () => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true, status: 201 } as Response);
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'supabase',
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_SECRET_KEY: 'sb_secret_test-key',
      }),
    );
    storage.onModuleInit();

    await storage.upload(
      {
        buffer: Buffer.from('supabase fixture'),
        originalname: 'sample.jpg',
        mimetype: 'image/jpeg',
      } as Express.Multer.File,
      'profile',
    );

    const headers = new Headers(fetch.mock.calls[0][1]?.headers);
    expect(headers.get('apikey')).toBe('sb_secret_test-key');
    expect(headers.get('Authorization')).toBeNull();
  });

  it('fails startup when production Supabase configuration is missing', () => {
    const storage = new MainImageStorageService(
      config({ NODE_ENV: 'production' }),
    );

    expect(() => storage.onModuleInit()).toThrow(
      'Supabase image storage requires SUPABASE_URL and SUPABASE_SECRET_KEY',
    );
  });

  it('rejects local storage in production', () => {
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'local',
        NODE_ENV: 'production',
      }),
    );

    expect(() => storage.onModuleInit()).toThrow(
      'Production image storage must use MAIN_UPLOAD_STORAGE=supabase',
    );
  });

  it('does not return a URL when the Supabase upload fails', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: false, status: 503 } as Response);
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'supabase',
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_SECRET_KEY: 'test-secret-key',
      }),
    );
    storage.onModuleInit();

    await expect(
      storage.upload(
        {
          buffer: Buffer.from('failed fixture'),
          originalname: 'failed.png',
          mimetype: 'image/png',
        } as Express.Multer.File,
        'profile',
      ),
    ).rejects.toThrow('Supabase image upload failed with status 503');
  });

  it('verifies migrated objects and reuses the same content-addressed URL on retry', async () => {
    const contents = Buffer.from('legacy image fixture');
    const getResponse = (): Response =>
      ({
        ok: true,
        status: 200,
        arrayBuffer: async () => Uint8Array.from(contents).buffer,
      }) as Response;
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 404 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 201 } as Response)
      .mockResolvedValueOnce(getResponse())
      .mockResolvedValueOnce(getResponse());
    const storage = new MainImageStorageService(
      config({
        MAIN_UPLOAD_STORAGE: 'supabase',
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_SECRET_KEY: 'test-secret-key',
      }),
    );
    storage.onModuleInit();

    const firstUrl = await storage.ensureLegacyImage(
      'artwork-1700000000000-12345.png',
      contents,
      'image/png',
    );
    const retryUrl = await storage.ensureLegacyImage(
      'artwork-1700000000000-12345.png',
      contents,
      'image/png',
    );

    expect(firstUrl).toBe(retryUrl);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(1);
  });
});
