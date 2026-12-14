import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { UserRole } from '../auth/auth.types';

export interface LiveKitConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
  roomPrefix: string;
  tokenTtlSeconds: number;
}

export interface LiveKitParticipantMetadata {
  role: UserRole;
  characterId: string | null;
  avatarUrl: string | null;
}

export interface SignLiveKitTokenOptions {
  identity: string;
  displayName: string;
  roomName: string;
  isModerator: boolean;
  metadata: LiveKitParticipantMetadata;
}

export interface SignedLiveKitToken {
  token: string;
  expiresAt: string;
}

const DEFAULT_ROOM_PREFIX = 'nri-panel';
const DEFAULT_TOKEN_TTL_SECONDS = 14_400; // 4 hours
const MIN_TOKEN_TTL_SECONDS = 60;
const MAX_TOKEN_TTL_SECONDS = 86_400; // 24 hours
const NBF_CLOCK_SKEW_SECONDS = 10;

function sanitizeRoomPrefix(raw: string | undefined): string {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 48) : DEFAULT_ROOM_PREFIX;
}

function parseTokenTtl(raw: string | undefined): number {
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_TOKEN_TTL_SECONDS;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_TOKEN_TTL_SECONDS;
  }
  return Math.min(MAX_TOKEN_TTL_SECONDS, Math.max(MIN_TOKEN_TTL_SECONDS, parsed));
}

function normalizeLiveKitUrl(raw: string | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return null;
    }
    return trimmed.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

@Injectable()
export class LiveKitTokenService {
  /**
   * Reads LiveKit configuration dynamically from process.env so integration tests
   * can safely override environment variables without reloading modules.
   */
  getConfig(): LiveKitConfig | null {
    const url = normalizeLiveKitUrl(process.env.LIVEKIT_URL);
    const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
    const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();

    if (!url || !apiKey || !apiSecret) {
      return null;
    }

    return {
      url,
      apiKey,
      apiSecret,
      roomPrefix: sanitizeRoomPrefix(process.env.LIVEKIT_ROOM_PREFIX),
      tokenTtlSeconds: parseTokenTtl(process.env.LIVEKIT_TOKEN_TTL_SECONDS),
    };
  }

  /**
   * Signs a standard LiveKit HS256 JWT access token using Node's native crypto module.
   */
  signAccessToken(
    config: LiveKitConfig,
    options: SignLiveKitTokenOptions,
  ): SignedLiveKitToken {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expSeconds = nowSeconds + config.tokenTtlSeconds;

    const header = {
      alg: 'HS256',
      typ: 'JWT',
    };

    const payload = {
      iss: config.apiKey,
      sub: options.identity,
      name: options.displayName,
      metadata: JSON.stringify(options.metadata),
      nbf: nowSeconds - NBF_CLOCK_SKEW_SECONDS,
      exp: expSeconds,
      video: {
        room: options.roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: false,
        roomAdmin: options.isModerator,
      },
    };

    const encodedHeader = encodeBase64Url(JSON.stringify(header));
    const encodedPayload = encodeBase64Url(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const signature = createHmac('sha256', config.apiSecret)
      .update(signingInput)
      .digest('base64url');

    return {
      token: `${signingInput}.${signature}`,
      expiresAt: new Date(expSeconds * 1000).toISOString(),
    };
  }
}
