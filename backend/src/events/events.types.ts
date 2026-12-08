export type SseEventPayload =
  | { type: 'CONNECTED'; role: 'GM' | 'PLAYER' }
  | { type: 'CHARACTER_UPDATED'; characterId: string }
  | { type: 'QUESTS_UPDATED' }
  | { type: 'ACCESS_REVOKED' };
