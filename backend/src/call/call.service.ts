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

export interface ActiveRecorderInfo {
  identity: string;
  displayName: string;
}

export interface CallStatusResponse {
  enabled: boolean;
  isActive: boolean;
  participantCount: number;
  roomName: string | null;
  pinnedIdentity: string | null;
  activeRecorders: ActiveRecorderInfo[];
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
  displayName: string;
  isRecording: boolean;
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
        activeRecorders: [],
      };
    }

    this.pruneExpiredPresence();
    const participantCount = this.countUniqueParticipants();
    const activeRecorders = this.getActiveRecorders();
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
      activeRecorders,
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
    isRecording = false,
  ): Promise<CallStatusResponse> {
    this.requireLiveKitConfig();

    const identity =
      user.role === 'GM' ? 'gm' : `player:${user.characterId}`;
    const sessionKey = `${identity}::${clientId.trim()}`;

    this.pruneExpiredPresence();
    const previousCount = this.countUniqueParticipants();
    const previousRecordersKey = this.getRecordersKey();

    if (inCall) {
      const displayName = await this.resolveDisplayName(user, identity);
      this.activeSessions.set(sessionKey, {
        identity,
        displayName,
        isRecording: Boolean(isRecording),
        expiresAt: Date.now() + PRESENCE_TTL_MS,
      });
    } else {
      this.activeSessions.delete(sessionKey);
    }

    const nextCount = this.countUniqueParticipants();
    const nextRecordersKey = this.getRecordersKey();
    if (
      nextCount !== previousCount ||
      nextRecordersKey !== previousRecordersKey
    ) {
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
    const previousRecordersKey = this.getRecordersKey();

    for (const [key, session] of Array.from(this.activeSessions.entries())) {
      if (session.identity === identity) {
        this.activeSessions.delete(key);
      }
    }

    const nextCount = this.countUniqueParticipants();
    const nextRecordersKey = this.getRecordersKey();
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

    if (
      nextCount !== previousCount ||
      nextRecordersKey !== previousRecordersKey ||
      pinCleared
    ) {
      this.eventsService.emitCallUpdated();
    }
  }

  private async resolveDisplayName(
    user: AuthUser,
    identity: string,
  ): Promise<string> {
    if (user.role === 'GM') {
      return 'Гейммастер';
    }
    const character = await this.prisma.character.findUnique({
      where: { id: user.characterId },
      select: { name: true },
    });
    const trimmed = character?.name?.trim() ?? '';
    return trimmed.length > 0 ? trimmed : identity;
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
    const beforeCount = this.countUniqueParticipants();
    const beforeRecordersKey = this.getRecordersKey();
    for (const [key, session] of Array.from(this.activeSessions.entries())) {
      if (session.expiresAt <= now) {
        this.activeSessions.delete(key);
      }
    }
    return (
      this.countUniqueParticipants() !== beforeCount ||
      this.getRecordersKey() !== beforeRecordersKey
    );
  }

  private countUniqueParticipants(): number {
    const identities = new Set<string>();
    for (const session of this.activeSessions.values()) {
      identities.add(session.identity);
    }
    return identities.size;
  }

  private getActiveRecorders(): ActiveRecorderInfo[] {
    const byIdentity = new Map<string, string>();
    for (const session of this.activeSessions.values()) {
      if (session.isRecording) {
        byIdentity.set(session.identity, session.displayName);
      }
    }
    return Array.from(byIdentity.entries())
      .map(([identity, displayName]) => ({ identity, displayName }))
      .sort((a, b) => {
        if (a.identity === 'gm' && b.identity !== 'gm') {
          return -1;
        }
        if (b.identity === 'gm' && a.identity !== 'gm') {
          return 1;
        }
        const byName = a.displayName.localeCompare(b.displayName, 'ru');
        return byName !== 0 ? byName : a.identity.localeCompare(b.identity);
      });
  }

  private getRecordersKey(): string {
    return this.getActiveRecorders()
      .map((item) => `${item.identity}:${item.displayName}`)
      .join('|');
  }
}
