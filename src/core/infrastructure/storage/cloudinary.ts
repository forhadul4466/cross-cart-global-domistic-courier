import { Readable } from 'stream';
import { v2 as cloudinary } from 'cloudinary';
import { config } from '@config/index.js';
import { BadRequestError } from '@core/errors/index.js';

export function isCloudinaryConfigured(): boolean {
  return Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);
}

export function configureCloudinary(): void {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true,
  });
}

export interface UploadOptions {
  folder: string;
  publicId?: string;
  resourceType?: 'raw' | 'auto' | 'image' | 'video';
}

export interface UploadResult {
  secureUrl: string;
  publicId: string;
}

export function uploadFile(
  buffer: Buffer,
  options: UploadOptions,
): Promise<UploadResult> {
  if (!isCloudinaryConfigured()) {
    throw new BadRequestError('File storage is not configured. Set CLOUDINARY_* env vars.');
  }
  configureCloudinary();
  return new Promise<UploadResult>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        public_id: options.publicId,
        resource_type: options.resourceType || 'image',
        overwrite: true,
      },
      (error, result) => {
        if (error) return reject(new Error(`Cloudinary upload failed: ${error.message}`));
        if (!result) return reject(new Error('Cloudinary upload failed: no result'));
        resolve({ secureUrl: result.secure_url, publicId: result.public_id });
      },
    );
    Readable.from(buffer).pipe(stream);
  });
}

export async function deleteFile(publicId: string, resourceType: 'image' | 'raw' | 'video' = 'image'): Promise<void> {
  if (!isCloudinaryConfigured()) return;
  configureCloudinary();
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
}

/**
 * Time-limited signed URL for a private asset. Cloudinary's signature covers
 * the expiry timestamp, so a leaked URL stops working when it expires.
 */
export function buildSignedUrl(
  publicId: string,
  resourceType: 'image' | 'raw' | 'video' = 'image',
  expiresInSeconds = 3600,
): string {
  if (!isCloudinaryConfigured()) {
    throw new BadRequestError('File storage is not configured. Set CLOUDINARY_* env vars.');
  }
  configureCloudinary();
  const extension = publicId.includes('.') ? publicId.split('.').pop()! : resourceType === 'raw' ? 'pdf' : 'jpg';
  const expiresAt = Math.floor(Date.now() / 1000) + Math.max(60, expiresInSeconds);
  return cloudinary.utils.private_download_url(publicId, extension, {
    resource_type: resourceType,
    type: 'upload',
    expires_at: expiresAt,
  });
}
