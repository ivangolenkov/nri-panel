import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './auth.types';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves a raw access token into an authenticated GM or PLAYER user.
   * Reads process.env.GM_TOKEN at runtime so tests and environments can override it dynamically.
   */
  async resolveToken(token: string): Promise<AuthUser | null> {
    if (!token || token.trim().length === 0) {
      return null;
    }

    const gmToken = process.env.GM_TOKEN;
    if (gmToken && gmToken.trim().length > 0 && token === gmToken) {
      return { role: 'GM' };
    }

    const character = await this.prisma.character.findUnique({
      where: { accessToken: token },
      select: { id: true },
    });

    if (!character) {
      return null;
    }

    return { role: 'PLAYER', characterId: character.id };
  }
}
