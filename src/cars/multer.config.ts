import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { diskStorage } from 'multer';
import { extname } from 'path';
import * as fs from 'fs';
import { carUploadDir } from '../common/utils/file-storage';

export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PHOTOS_PER_UPLOAD = 5;
export const ALLOWED_IMAGE_MIMETYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/** Multer options for car photo uploads: images only, 5 MB each, stored on disk. */
export const carPhotoMulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      const dir = carUploadDir();
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`);
    },
  }),
  limits: { fileSize: MAX_PHOTO_SIZE_BYTES, files: MAX_PHOTOS_PER_UPLOAD },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMETYPES.includes(file.mimetype)) {
      return cb(
        new BadRequestException(
          `Only image files are allowed (${ALLOWED_IMAGE_MIMETYPES.join(', ')}). Got "${file.mimetype}"`,
        ),
        false,
      );
    }
    cb(null, true);
  },
};
