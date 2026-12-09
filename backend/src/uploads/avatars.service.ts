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
    const processedBuffer = await this.processImageBuffer(buffer);
    return this.writeProcessedAvatar(characterId, processedBuffer);
  }

  /**
   * Decodes and validates a base64 image data URL (webp/png/jpeg) and normalizes it to 256x256 WebP in memory.
   */
  async decodeAndValidateAvatarDataUrl(dataUrl: string): Promise<Buffer> {
    const match = /^data:image\/(webp|png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new BadRequestException(
        'Invalid avatarDataUrl format. Expected data:image/(webp|png|jpeg);base64,...',
      );
    }

    const base64Body = match[2].replace(/\s+/g, '');
    const rawBuffer = Buffer.from(base64Body, 'base64');
    if (rawBuffer.length === 0 || rawBuffer.length > MAX_AVATAR_FILE_SIZE) {
      throw new BadRequestException(
        'Avatar data exceeds maximum allowed size (5 MB) or is empty',
      );
    }

    return this.processImageBuffer(rawBuffer);
  }

  /**
   * Writes an already-processed WebP avatar buffer into UPLOAD_DIR and returns its `/uploads/<filename>` URL.
   */
  async writeProcessedAvatar(
    characterId: string,
    processedBuffer: Buffer,
  ): Promise<string> {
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
   * Reads an existing avatar file from UPLOAD_DIR as a `data:image/webp;base64,...` data URL, or returns null if missing.
   */
  async readAvatarAsDataUrl(
    avatarUrl: string | null | undefined,
  ): Promise<string | null> {
    const filePath = this.resolveAvatarFilePath(avatarUrl);
    if (!filePath) {
      return null;
    }

    try {
      const buffer = await fs.promises.readFile(filePath);
      if (buffer.length === 0) {
        return null;
      }
      return `data:image/webp;base64,${buffer.toString('base64')}`;
    } catch (error) {
      if (isErrnoException(error) && error.code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Deletes an avatar file referenced by its `/uploads/<filename>` URL, ignoring ENOENT.
   */
  async deleteAvatarByUrl(avatarUrl: string | null | undefined): Promise<void> {
    const filePath = this.resolveAvatarFilePath(avatarUrl);
    if (!filePath) {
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

  private async processImageBuffer(buffer: Buffer): Promise<Buffer> {
    try {
      return await sharp(buffer)
        .resize(256, 256, { fit: 'cover' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException('Invalid or corrupted image file');
    }
  }

  private resolveAvatarFilePath(
    avatarUrl: string | null | undefined,
  ): string | null {
    if (!avatarUrl || !avatarUrl.startsWith('/uploads/')) {
      return null;
    }

    const filename = path.basename(avatarUrl);
    if (!filename || filename === '.' || filename === '..') {
      return null;
    }

    const uploadDir = resolveUploadDir();
    const filePath = path.resolve(uploadDir, filename);
    const uploadDirPrefix = uploadDir.endsWith(path.sep)
      ? uploadDir
      : `${uploadDir}${path.sep}`;

    if (!filePath.startsWith(uploadDirPrefix)) {
      return null;
    }

    return filePath;
  }
}
