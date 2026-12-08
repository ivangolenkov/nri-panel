import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

export type UserRole = 'GM' | 'PLAYER';

export type AuthUser =
  | { role: 'GM' }
  | { role: 'PLAYER'; characterId: string };

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  accessToken?: string;
}

export function requirePlayerCharacterId(user: AuthUser): string {
  if (user.role !== 'PLAYER') {
    throw new ForbiddenException('Only players can access this endpoint');
  }
  return user.characterId;
}
