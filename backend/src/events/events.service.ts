import { randomUUID } from 'node:crypto';
import { Injectable, MessageEvent, OnModuleDestroy } from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import type { AuthenticatedRequest, UserRole } from '../auth/auth.types';
import type { SseEventPayload } from './events.types';

export const SSE_KEEP_ALIVE_INTERVAL_MS = 25_000;

interface SseClient {
  id: string;
  role: UserRole;
  characterId?: string;
  token: string;
  subject: Subject<MessageEvent>;
  heartbeatTimer: ReturnType<typeof setInterval>;
}

export interface SubscribeSseOptions {
  role: UserRole;
  characterId?: string;
  token: string;
  request: AuthenticatedRequest;
  signal?: AbortSignal;
}

@Injectable()
export class EventsService implements OnModuleDestroy {
  private readonly clients = new Map<string, SseClient>();

  /**
   * Registers an active SSE client stream with a 25s keep-alive heartbeat and automatic teardown on disconnect.
   */
  subscribe(options: SubscribeSseOptions): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      if (options.signal?.aborted || options.request.destroyed) {
        subscriber.complete();
        return;
      }

      const clientId = randomUUID();
      const subject = new Subject<MessageEvent>();

      const heartbeatTimer = setInterval(() => {
        if (!subject.closed) {
          subject.next({ comment: 'keep-alive' });
        }
      }, SSE_KEEP_ALIVE_INTERVAL_MS);
      heartbeatTimer.unref();

      const client: SseClient = {
        id: clientId,
        role: options.role,
        characterId: options.characterId,
        token: options.token,
        subject,
        heartbeatTimer,
      };

      this.clients.set(clientId, client);

      const innerSubscription = subject.subscribe(subscriber);

      const onDisconnect = (): void => {
        this.closeClient(clientId, false);
      };

      const closeSource = options.request.res ?? options.request.socket;
      closeSource?.on('close', onDisconnect);
      options.signal?.addEventListener('abort', onDisconnect, { once: true });

      subject.next({
        data: {
          type: 'CONNECTED',
          role: options.role,
        } satisfies SseEventPayload,
      });

      return () => {
        closeSource?.off('close', onDisconnect);
        options.signal?.removeEventListener('abort', onDisconnect);
        this.closeClient(clientId, false);
        innerSubscription.unsubscribe();
      };
    });
  }

  /**
   * Broadcasts a lightweight CHARACTER_UPDATED invalidation signal without private payload.
   */
  emitCharacterUpdated(characterId: string): void {
    this.broadcast({
      type: 'CHARACTER_UPDATED',
      characterId,
    });
  }

  /**
   * Broadcasts a lightweight QUESTS_UPDATED invalidation signal without private payload.
   */
  emitQuestsUpdated(): void {
    this.broadcast({
      type: 'QUESTS_UPDATED',
    });
  }

  /**
   * Broadcasts a lightweight RELATIONS_UPDATED invalidation signal without private payload.
   */
  emitRelationsUpdated(): void {
    this.broadcast({
      type: 'RELATIONS_UPDATED',
    });
  }

  /**
   * Sends a ROLLS_UPDATED invalidation signal only to clients permitted to see the roll.
   * - Public roll / clear: all connected clients.
   * - Private GM roll: GM clients only.
   * - Private player roll: GM clients and the rolling character's clients.
   */
  emitRollsUpdated(scope?: {
    isPrivate?: boolean;
    rollerRole?: UserRole;
    characterId?: string | null;
  }): void {
    const payload: SseEventPayload = { type: 'ROLLS_UPDATED' };
    if (!scope?.isPrivate) {
      this.broadcast(payload);
      return;
    }

    for (const client of Array.from(this.clients.values())) {
      if (client.subject.closed) {
        continue;
      }
      const isGm = client.role === 'GM';
      const isOwner =
        scope.rollerRole === 'PLAYER' &&
        Boolean(scope.characterId) &&
        client.characterId === scope.characterId;

      if (isGm || isOwner) {
        client.subject.next({ data: payload });
      }
    }
  }

  /**
   * Broadcasts a lightweight CALL_UPDATED invalidation signal without private payload.
   */
  emitCallUpdated(): void {
    this.broadcast({
      type: 'CALL_UPDATED',
    });
  }

  /**
   * Broadcasts a lightweight SESSION_RESTORED invalidation signal without private payload.
   */
  emitSessionRestored(): void {
    this.broadcast({
      type: 'SESSION_RESTORED',
    });
  }

  /**
   * Sends ACCESS_REVOKED and closes active PLAYER SSE streams whose token is missing
   * or maps to a different characterId after a full session restore.
   */
  reconcilePlayerSessions(validTokenToCharacterId: Map<string, string>): void {
    for (const client of Array.from(this.clients.values())) {
      if (client.role !== 'PLAYER') {
        continue;
      }
      const expectedCharacterId = validTokenToCharacterId.get(client.token);
      if (!expectedCharacterId || expectedCharacterId !== client.characterId) {
        this.closeClient(client.id, true);
      }
    }
  }

  /**
   * Sends ACCESS_REVOKED and closes active SSE streams matching the revoked character token.
   */
  revokeTokenAccess(token: string): void {
    for (const client of Array.from(this.clients.values())) {
      if (client.token === token) {
        this.closeClient(client.id, true);
      }
    }
  }

  /**
   * Sends ACCESS_REVOKED and closes all active SSE streams belonging to a deleted character.
   */
  revokeCharacterAccess(characterId: string): void {
    for (const client of Array.from(this.clients.values())) {
      if (client.characterId === characterId) {
        this.closeClient(client.id, true);
      }
    }
  }

  onModuleDestroy(): void {
    for (const clientId of Array.from(this.clients.keys())) {
      this.closeClient(clientId, false);
    }
  }

  private broadcast(payload: SseEventPayload): void {
    for (const client of Array.from(this.clients.values())) {
      if (!client.subject.closed) {
        client.subject.next({ data: payload });
      }
    }
  }

  private closeClient(clientId: string, sendRevokedEvent: boolean): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    this.clients.delete(clientId);
    clearInterval(client.heartbeatTimer);

    if (sendRevokedEvent && !client.subject.closed) {
      client.subject.next({
        data: {
          type: 'ACCESS_REVOKED',
        } satisfies SseEventPayload,
      });
    }

    if (!client.subject.closed) {
      client.subject.complete();
    }
  }
}
