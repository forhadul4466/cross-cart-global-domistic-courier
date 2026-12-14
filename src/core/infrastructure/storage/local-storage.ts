import fs from 'fs';
import path from 'path';
import { config } from '@config/index.js';

const SAFE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

export function getLocalUploadsDir(): string {
  return path.resolve(config.upload.path);
}

/** Plain file names only: no separators, no dot-segments, no dotfiles. */
export function isSafeLocalFileName(fileName: string): boolean {
  return SAFE_FILE_NAME.test(fileName) && !fileName.includes('..');
}

export function buildLocalFileName(stem: string, extension: string): string {
  const safeStem = stem.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 150) || 'file';
  const safeExtension = extension.replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'bin';
  return `${safeStem}.${safeExtension}`;
}

export function resolveLocalFilePath(fileName: string): string {
  if (!isSafeLocalFileName(fileName)) throw new Error('Unsafe upload file name');
  const root = getLocalUploadsDir();
  const target = path.join(root, fileName);
  if (path.dirname(target) !== root) throw new Error('Unsafe upload file name');
  return target;
}

export async function writeLocalFile(fileName: string, buffer: Buffer): Promise<void> {
  const target = resolveLocalFilePath(fileName);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, buffer);
}

export async function removeLocalFile(fileName: string): Promise<void> {
  if (!isSafeLocalFileName(fileName)) return;
  await fs.promises.unlink(resolveLocalFilePath(fileName)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
}

/**
 * Origin for absolute upload links: PUBLIC_API_URL when set (only its origin is
 * kept), otherwise the origin of the current request.
 */
export function resolveUploadOrigin(requestOrigin?: string): string {
  const configured = config.upload.publicApiUrl;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Malformed value: fall back to the request origin below.
    }
  }
  return requestOrigin ?? '';
}

export function buildUploadUrl(origin: string, fileName: string): string {
  return `${origin}/uploads/${encodeURIComponent(fileName)}`;
}
