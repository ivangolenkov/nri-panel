import type { SseEvent } from '../types/api';

export interface SseConnection {
  close: () => void;
}

export interface ConnectSseOptions {
  token: string;
  onEvent: (event: SseEvent) => void;
  onOpen?: () => void;
  onError?: (error: Event) => void;
}

function parseSseEvent(raw: string): SseEvent | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) {
      return null;
    }

    const candidate = parsed as {
      type?: unknown;
      characterId?: unknown;
      role?: unknown;
    };

    switch (candidate.type) {
      case 'CONNECTED':
        if (candidate.role === 'GM' || candidate.role === 'PLAYER') {
          return { type: 'CONNECTED', role: candidate.role };
        }
        return null;
      case 'CHARACTER_UPDATED':
        if (typeof candidate.characterId === 'string') {
          return {
            type: 'CHARACTER_UPDATED',
            characterId: candidate.characterId,
          };
        }
        return null;
      case 'QUESTS_UPDATED':
        return { type: 'QUESTS_UPDATED' };
      case 'RELATIONS_UPDATED':
        return { type: 'RELATIONS_UPDATED' };
      case 'ROLLS_UPDATED':
        return { type: 'ROLLS_UPDATED' };
      case 'CALL_UPDATED':
        return { type: 'CALL_UPDATED' };
      case 'SESSION_RESTORED':
        return { type: 'SESSION_RESTORED' };
      case 'ACCESS_REVOKED':
        return { type: 'ACCESS_REVOKED' };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/**
 * Opens an EventSource subscription to /api/events?token=...
 * Automatically closes the stream when ACCESS_REVOKED is received or close() is called.
 */
export function connectSse(options: ConnectSseOptions): SseConnection {
  if (typeof EventSource === 'undefined') {
    return {
      close: () => {},
    };
  }

  const url = `/api/events?token=${encodeURIComponent(options.token)}`;
  const source = new EventSource(url);
  let closed = false;

  const close = (): void => {
    if (closed) {
      return;
    }
    closed = true;
    source.onopen = null;
    source.onmessage = null;
    source.onerror = null;
    source.close();
  };

  source.onopen = () => {
    options.onOpen?.();
  };

  source.onmessage = (message: MessageEvent<string>) => {
    const event = parseSseEvent(message.data);
    if (!event) {
      return;
    }

    if (event.type === 'ACCESS_REVOKED') {
      close();
    }

    options.onEvent(event);
  };

  source.onerror = (event: Event) => {
    options.onError?.(event);
  };

  return { close };
}
