import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';

export const MAX_AVATAR_FILE_SIZE = 5 * 1024 * 1024;

export const ALLOWED_AVATAR_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function resolveUploadDir(): string {
  const configured = process.env.UPLOAD_DIR;
  const target =
    configured && configured.trim().length > 0
      ? configured.trim()
      : './data/uploads';
  return path.resolve(target);
}

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error;
}

@Injectable()
export class AvatarsService {
  /**
   * Validates that an uploaded avatar file exists, has non-empty content, and uses an allowed MIME type.
   */
  validateAvatarFile(
    file: Express.Multer.File | undefined,
  ): Express.Multer.File {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Avatar file is required');
    }

    if (!ALLOWED_AVATAR_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        'Unsupported avatar MIME type. Allowed: image/jpeg, image/png, image/webp',
      );
    }

    return file;
  }

  /**
   * Resizes the uploaded image to 256x256 cover WebP, saves it to UPLOAD_DIR, and returns its public URL path.
   */
  async saveAvatar(characterId: string, buffer: Buffer): Promise<string> {
    let processedBuffer: Buffer;
    try {
      processedBuffer = await sharp(buffer)
        .resize(256, 256, { fit: 'cover' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException('Invalid or corrupted image file');
    }

    const uploadDir = resolveUploadDir();
    await fs.promises.mkdir(uploadDir, { recursive: true });

    const safeCharId = path
      .basename(characterId)
      .replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `${safeCharId || 'character'}-${randomUUID()}.webp`;
    const filePath = path.join(uploadDir, filename);

    await fs.promises.writeFile(filePath, processedBuffer);
    return `/uploads/${filename}`;
  }

  /**
   * Deletes an avatar file referenced by its `/uploads/<filename>` URL, ignoring ENOENT.
   */
  async deleteAvatarByUrl(avatarUrl: string | null | undefined): Promise<void> {
    if (!avatarUrl || !avatarUrl.startsWith('/uploads/')) {
      return;
    }

    const filename = path.basename(avatarUrl);
    if (!filename || filename === '.' || filename === '..') {
      return;
    }

    const uploadDir = resolveUploadDir();
    const filePath = path.resolve(uploadDir, filename);
    const uploadDirPrefix = uploadDir.endsWith(path.sep)
      ? uploadDir
      : `${uploadDir}${path.sep}`;

    if (!filePath.startsWith(uploadDirPrefix)) {
      return;
    }

    try {
      await fs.promises.unlink(filePath);
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }
}
