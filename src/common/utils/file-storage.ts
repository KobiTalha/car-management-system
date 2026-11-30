import { join } from 'path';

/** Root folder for user uploads (configurable with UPLOAD_DIR). */
export function uploadRoot(): string {
  return process.env.UPLOAD_DIR ?? 'uploads';
}

/** Folder where car photos are stored on disk. */
export function carUploadDir(): string {
  return join(uploadRoot(), 'cars');
}

/** Absolute/relative path of one stored photo file. */
export function carPhotoPath(filename: string): string {
  return join(carUploadDir(), filename);
}

/** Public URL a photo is served at (see useStaticAssets in main.ts). */
export function carPhotoUrl(filename: string): string {
  return `/uploads/cars/${filename}`;
}
