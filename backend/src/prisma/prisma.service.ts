import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Ensures SQLite connection URL enforces a single pooled connection so
 * connection-scoped PRAGMAs (especially foreign_keys = ON) apply consistently.
 */
export function normalizeSqliteUrl(url: string | undefined): string {
  if (!url || url.trim() === '') {
    throw new Error('DATABASE_URL environment variable is not set');
  }
  const trimmed = url.trim();
  if (/(?:^|[?&])connection_limit=/.test(trimmed)) {
    return trimmed;
  }
  const separator = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${separator}connection_limit=1`;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({
      datasources: {
        db: {
          url: normalizeSqliteUrl(process.env.DATABASE_URL),
        },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    await this.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await this.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await this.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
