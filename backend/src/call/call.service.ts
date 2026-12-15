import {
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { LiveKitConfig, LiveKitTokenService } from './livekit-token.service';

export interface CallStatusResponse {
  enabled: boolean;
  isActive: boolean;
  participantCount: number;
  roomName: string | null;
  pinnedIdentity: string | null;
}

export interface CallTokenResponse {
  url: string;
  token: string;
  roomName: string;
  identity: string;
  displayName: string;
  isModerator: boolean;
  expiresAt: string;
}

interface ActiveCallSession {
  identity: string;
  expiresAt: number;
}

const DEFAULT_CALL_ROOM_ID = 'default';
const DEFAULT_CALL_ROOM_SLUG = 'main';
const PRESENCE_TTL_MS = 60_000;
const PRESENCE_SWEEP_INTERVAL_MS = 15_000;

@Injectable()
export class CallService implements OnModuleDestroy {
  private readonly activeSessions = new Map<string, ActiveCallSession>();
  private readonly sweepTimer: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
    private readonly liveKitTokenService: LiveKitTokenService,
  ) {
    this.sweepTimer = setInterval(() => {
      const changed = this.pruneExpiredPresence();
      if (changed) {
        this.eventsService.emitCallUpdated();
      }
    }, PRESENCE_SWEEP_INTERVAL_MS);
    this.sweepTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweepTimer);
    this.activeSessions.clear();
  }

  async getStatus(): Promise<CallStatusResponse> {
    const config = this.liveKitTokenService.getConfig();
    if (!config) {
      return {
        enabled: false,
        isActive: false,
        participantCount: 0,
        roomName: null,
        pinnedIdentity: null,
      };
    }

    this.pruneExpiredPresence();
    const participantCount = this.countUniqueParticipants();
    const room = await this.prisma.callRoom.findUnique({
      where: { id: DEFAULT_CALL_ROOM_ID },
      select: { pinnedIdentity: true },
    });

    return {
      enabled: true,
      isActive: participantCount > 0,
      participantCount,
      roomName: config.roomPrefix,
      pinnedIdentity: room?.pinnedIdentity ?? null,
    };
  }

  async createJoinToken(user: AuthUser): Promise<CallTokenResponse> {
    const config = this.requireLiveKitConfig();
    const roomName = config.roomPrefix;

    if (user.role === 'GM') {
      const identity = 'gm';
      const displayName = 'Гейммастер';
      const signed = this.liveKitTokenService.signAccessToken(config, {
        identity,
        displayName,
        roomName,
        isModerator: true,
        metadata: {
          role: 'GM',
          characterId: null,
          avatarUrl: null,
        },
      });

      return {
        url: config.url,
        token: signed.token,
        roomName,
        identity,
        displayName,
        isModerator: true,
        expiresAt: signed.expiresAt,
      };
    }

    const character = await this.prisma.character.findUnique({
      where: { id: user.characterId },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
      },
    });

    if (!character) {
      throw new NotFoundException('Character not found');
    }

    const identity = `player:${character.id}`;
    const displayName = character.name;
    const signed = this.liveKitTokenService.signAccessToken(config, {
      identity,
      displayName,
      roomName,
      isModerator: false,
      metadata: {
        role: 'PLAYER',
        characterId: character.id,
        avatarUrl: character.avatarUrl,
      },
    });

    return {
      url: config.url,
      token: signed.token,
      roomName,
      identity,
      displayName,
      isModerator: false,
      expiresAt: signed.expiresAt,
    };
  }

  async updatePresence(
    user: AuthUser,
    inCall: boolean,
    clientId: string,
  ): Promise<CallStatusResponse> {
    this.requireLiveKitConfig();

    const identity =
      user.role === 'GM' ? 'gm' : `player:${user.characterId}`;
    const sessionKey = `${identity}::${clientId.trim()}`;

    this.pruneExpiredPresence();
    const previousCount = this.countUniqueParticipants();

    if (inCall) {
      this.activeSessions.set(sessionKey, {
        identity,
        expiresAt: Date.now() + PRESENCE_TTL_MS,
      });
    } else {
      this.activeSessions.delete(sessionKey);
    }

    const nextCount = this.countUniqueParticipants();
    if (nextCount !== previousCount) {
      this.eventsService.emitCallUpdated();
    }

    return this.getStatus();
  }

  async updatePinnedParticipant(
    identity: string | null,
  ): Promise<CallStatusResponse> {
    this.requireLiveKitConfig();

    const normalized = identity === null ? null : identity.trim();
    const pinnedIdentity = normalized && normalized.length > 0 ? normalized : null;

    await this.prisma.callRoom.upsert({
      where: { id: DEFAULT_CALL_ROOM_ID },
      create: {
        id: DEFAULT_CALL_ROOM_ID,
        roomSlug: DEFAULT_CALL_ROOM_SLUG,
        isActive: false,
        pinnedIdentity,
      },
      update: {
        pinnedIdentity,
      },
    });

    this.eventsService.emitCallUpdated();
    return this.getStatus();
  }

  async evictCharacter(characterId: string): Promise<void> {
    const identity = `player:${characterId}`;
    this.pruneExpiredPresence();
    const previousCount = this.countUniqueParticipants();

    for (const [key, session] of Array.from(this.activeSessions.entries())) {
      if (session.identity === identity) {
        this.activeSessions.delete(key);
      }
    }

    const nextCount = this.countUniqueParticipants();
    let pinCleared = false;

    const existing = await this.prisma.callRoom.findUnique({
      where: { id: DEFAULT_CALL_ROOM_ID },
      select: { pinnedIdentity: true },
    });

    if (existing?.pinnedIdentity === identity) {
      await this.prisma.callRoom.update({
        where: { id: DEFAULT_CALL_ROOM_ID },
        data: { pinnedIdentity: null },
      });
      pinCleared = true;
    }

    if (nextCount !== previousCount || pinCleared) {
      this.eventsService.emitCallUpdated();
    }
  }

  private requireLiveKitConfig(): LiveKitConfig {
    const config = this.liveKitTokenService.getConfig();
    if (!config) {
      throw new ServiceUnavailableException(
        'LiveKit calls are not configured on this server',
      );
    }
    return config;
  }

  private pruneExpiredPresence(): boolean {
    const now = Date.now();
    const before = this.countUniqueParticipants();
    for (const [key, session] of Array.from(this.activeSessions.entries())) {
      if (session.expiresAt <= now) {
        this.activeSessions.delete(key);
      }
    }
    return this.countUniqueParticipants() !== before;
  }

  private countUniqueParticipants(): number {
    const identities = new Set<string>();
    for (const session of this.activeSessions.values()) {
      identities.add(session.identity);
    }
    return identities.size;
  }
}
