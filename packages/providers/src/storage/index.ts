import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { StorageProvider } from '../types';

function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes('..')) throw new Error('Invalid storage key');
  return key;
}

/** Local disk storage. Files are private; access is via HMAC-signed, short-lived URLs served by the API. */
export class LocalStorageProvider implements StorageProvider {
  readonly code = 'local';
  constructor(private readonly dir: string, private readonly secret: string, private readonly baseUrl: string) {}

  async put(key: string, data: Buffer): Promise<void> {
    const p = path.join(this.dir, safeKey(key));
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, data);
  }
  async get(key: string): Promise<Buffer> {
    return readFile(path.join(this.dir, safeKey(key)));
  }
  async delete(key: string): Promise<void> {
    await rm(path.join(this.dir, safeKey(key)), { force: true });
  }
  sign(key: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`${key}:${exp}`).digest('hex');
  }
  verify(key: string, exp: number, sig: string): boolean {
    if (exp < Math.floor(Date.now() / 1000)) return false;
    const a = Buffer.from(this.sign(key, exp));
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  async getSignedUrl(key: string, ttlSeconds: number): Promise<string> {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    return `${this.baseUrl}/files/${encodeURIComponent(safeKey(key))}?exp=${exp}&sig=${this.sign(key, exp)}`;
  }
}

/** S3-compatible storage (AWS S3, Cloudflare R2, MinIO, Wasabi...). */
export class S3StorageProvider implements StorageProvider {
  readonly code = 's3';
  private client: Promise<{ s3: import('@aws-sdk/client-s3').S3Client; sdk: typeof import('@aws-sdk/client-s3'); presign: typeof import('@aws-sdk/s3-request-presigner').getSignedUrl }>;
  constructor(private readonly cfg: { endpoint?: string; bucket: string; accessKey: string; secretKey: string; region?: string }) {
    this.client = (async () => {
      const sdk = await import('@aws-sdk/client-s3');
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
      const s3 = new sdk.S3Client({ region: cfg.region ?? 'auto', endpoint: cfg.endpoint, forcePathStyle: !!cfg.endpoint, credentials: { accessKeyId: cfg.accessKey, secretAccessKey: cfg.secretKey } });
      return { s3, sdk, presign: getSignedUrl };
    })();
  }
  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const { s3, sdk } = await this.client;
    await s3.send(new sdk.PutObjectCommand({ Bucket: this.cfg.bucket, Key: safeKey(key), Body: data, ContentType: contentType, ServerSideEncryption: 'AES256' }));
  }
  async get(key: string): Promise<Buffer> {
    const { s3, sdk } = await this.client;
    const out = await s3.send(new sdk.GetObjectCommand({ Bucket: this.cfg.bucket, Key: safeKey(key) }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }
  async delete(key: string): Promise<void> {
    const { s3, sdk } = await this.client;
    await s3.send(new sdk.DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: safeKey(key) }));
  }
  async getSignedUrl(key: string, ttlSeconds: number): Promise<string> {
    const { s3, sdk, presign } = await this.client;
    return presign(s3, new sdk.GetObjectCommand({ Bucket: this.cfg.bucket, Key: safeKey(key) }), { expiresIn: ttlSeconds });
  }
}
