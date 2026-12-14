export type SseEventPayload =
  | { type: 'CONNECTED'; role: 'GM' | 'PLAYER' }
  | { type: 'CHARACTER_UPDATED'; characterId: string }
  | { type: 'QUESTS_UPDATED' }
  | { type: 'RELATIONS_UPDATED' }
  | { type: 'ROLLS_UPDATED' }
  | { type: 'CALL_UPDATED' }
  | { type: 'SESSION_RESTORED' }
  | { type: 'ACCESS_REVOKED' };
