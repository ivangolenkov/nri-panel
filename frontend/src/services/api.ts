import type {
  CallStatus,
  CallTokenResponse,
  Character,
  CharacterNote,
  CreateCharacterNotePayload,
  CreateCharacterPayload,
  CreateGmRelationPayload,
  CreateInventoryItemPayload,
  CreatePlayerNotePayload,
  CreatePlayerRelationPayload,
  CreateQuestPayload,
  CreateQuestStepPayload,
  CreateRollPayload,
  CreateSkillPayload,
  CreateSpellPayload,
  CreateStatusEffectPayload,
  DiceRoll,
  GmCharacter,
  GmQuest,
  InventoryItem,
  PartyMember,
  PlayerNote,
  PlayerQuest,
  Relation,
  ReorderQuestStepsPayload,
  RestoreSessionResult,
  SessionSnapshot,
  Skill,
  Spell,
  StatName,
  StatusEffect,
  UpdateCharacterNotePayload,
  UpdateCharacterPayload,
  UpdateGmRelationPayload,
  UpdateInventoryItemPayload,
  UpdateNoteVisibilityPayload,
  UpdatePlayerNotePayload,
  UpdatePlayerRelationPayload,
  UpdateQuestPayload,
  UpdateQuestStepPayload,
  UpdateSkillPayload,
  UpdateSpellPayload,
  UpdateStatusEffectPayload,
  Visibility,
} from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export class ApiUnauthorizedError extends ApiError {
  constructor(message = 'Доступ не авторизован', data?: unknown) {
    super(401, message, data);
    this.name = 'ApiUnauthorizedError';
  }
}

export class ApiForbiddenError extends ApiError {
  constructor(message = 'Недостаточно прав доступа', data?: unknown) {
    super(403, message, data);
    this.name = 'ApiForbiddenError';
  }
}

export interface ApiRequestOptions {
  token?: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

interface ErrorResponsePayload {
  message?: string | string[];
  error?: string;
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const payload = data as ErrorResponsePayload;
    if (Array.isArray(payload.message) && payload.message.length > 0) {
      return payload.message.join(', ');
    }
    if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
      return payload.message;
    }
  }
  return fallback;
}

async function parseErrorBody(response: Response): Promise<unknown> {
  if (typeof response.json !== 'function') {
    return undefined;
  }
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * Executes an API HTTP request with optional X-Access-Token authentication,
 * 204 No Content handling, and typed error mapping.
 */
export async function apiRequest<T>(
  url: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
  };

  if (options.token) {
    headers['X-Access-Token'] = options.token;
  }

  let serializedBody: BodyInit | undefined;
  if (options.body !== undefined) {
    if (typeof FormData !== 'undefined' && options.body instanceof FormData) {
      serializedBody = options.body;
    } else {
      headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
      serializedBody = JSON.stringify(options.body);
    }
  }

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: serializedBody,
    signal: options.signal,
  });

  if (!response.ok) {
    const errorData = await parseErrorBody(response);
    const fallback = response.statusText || `HTTP ${response.status}`;
    const message = extractErrorMessage(errorData, fallback);

    if (response.status === 401) {
      throw new ApiUnauthorizedError(message, errorData);
    }
    if (response.status === 403) {
      throw new ApiForbiddenError(message, errorData);
    }
    throw new ApiError(response.status, message, errorData);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const playerApi = {
  getMe(token: string): Promise<Character> {
    return apiRequest<Character>('/api/me', { token, method: 'GET' });
  },

  getParty(token: string): Promise<PartyMember[]> {
    return apiRequest<PartyMember[]>('/api/party', { token, method: 'GET' });
  },

  getQuests(token: string): Promise<PlayerQuest[]> {
    return apiRequest<PlayerQuest[]>('/api/quests', { token, method: 'GET' });
  },

  getRelations(token: string): Promise<Relation[]> {
    return apiRequest<Relation[]>('/api/relations', { token, method: 'GET' });
  },

  createRelation(
    token: string,
    payload: CreatePlayerRelationPayload,
  ): Promise<Relation> {
    return apiRequest<Relation>('/api/me/relations', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateRelation(
    token: string,
    relationId: string,
    payload: UpdatePlayerRelationPayload,
  ): Promise<Relation> {
    return apiRequest<Relation>(
      `/api/me/relations/${encodeURIComponent(relationId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteRelation(token: string, relationId: string): Promise<void> {
    return apiRequest<void>(
      `/api/me/relations/${encodeURIComponent(relationId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  spendStat(token: string, stat: StatName): Promise<Character> {
    return apiRequest<Character>('/api/me/spend-stat', {
      token,
      method: 'POST',
      body: { stat },
    });
  },

  updateMe(token: string, payload: UpdateCharacterPayload): Promise<Character> {
    return apiRequest<Character>('/api/me', {
      token,
      method: 'PATCH',
      body: payload,
    });
  },

  levelUp(token: string): Promise<Character> {
    return apiRequest<Character>('/api/me/level-up', {
      token,
      method: 'POST',
    });
  },

  uploadAvatar(token: string, file: File): Promise<Character> {
    const formData = new FormData();
    formData.append('file', file);

    return apiRequest<Character>('/api/me/avatar', {
      token,
      method: 'POST',
      body: formData,
    });
  },

  createSkill(token: string, payload: CreateSkillPayload): Promise<Skill> {
    return apiRequest<Skill>('/api/me/skills', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateSkill(
    token: string,
    skillId: string,
    payload: UpdateSkillPayload,
  ): Promise<Skill> {
    return apiRequest<Skill>(`/api/me/skills/${encodeURIComponent(skillId)}`, {
      token,
      method: 'PATCH',
      body: payload,
    });
  },

  deleteSkill(token: string, skillId: string): Promise<void> {
    return apiRequest<void>(`/api/me/skills/${encodeURIComponent(skillId)}`, {
      token,
      method: 'DELETE',
    });
  },

  createSpell(token: string, payload: CreateSpellPayload): Promise<Spell> {
    return apiRequest<Spell>('/api/me/spells', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateSpell(
    token: string,
    spellId: string,
    payload: UpdateSpellPayload,
  ): Promise<Spell> {
    return apiRequest<Spell>(`/api/me/spells/${encodeURIComponent(spellId)}`, {
      token,
      method: 'PATCH',
      body: payload,
    });
  },

  deleteSpell(token: string, spellId: string): Promise<void> {
    return apiRequest<void>(`/api/me/spells/${encodeURIComponent(spellId)}`, {
      token,
      method: 'DELETE',
    });
  },

  createEffect(
    token: string,
    payload: CreateStatusEffectPayload,
  ): Promise<StatusEffect> {
    return apiRequest<StatusEffect>('/api/me/effects', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateEffect(
    token: string,
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ): Promise<StatusEffect> {
    return apiRequest<StatusEffect>(
      `/api/me/effects/${encodeURIComponent(effectId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteEffect(token: string, effectId: string): Promise<void> {
    return apiRequest<void>(
      `/api/me/effects/${encodeURIComponent(effectId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createInventoryItem(
    token: string,
    payload: CreateInventoryItemPayload,
  ): Promise<InventoryItem> {
    return apiRequest<InventoryItem>('/api/me/inventory', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateInventoryItem(
    token: string,
    itemId: string,
    payload: UpdateInventoryItemPayload,
  ): Promise<InventoryItem> {
    return apiRequest<InventoryItem>(
      `/api/me/inventory/${encodeURIComponent(itemId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteInventoryItem(token: string, itemId: string): Promise<void> {
    return apiRequest<void>(
      `/api/me/inventory/${encodeURIComponent(itemId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createPlayerNote(
    token: string,
    payload: CreatePlayerNotePayload,
  ): Promise<PlayerNote> {
    return apiRequest<PlayerNote>('/api/me/player-notes', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updatePlayerNote(
    token: string,
    noteId: string,
    payload: UpdatePlayerNotePayload,
  ): Promise<PlayerNote> {
    return apiRequest<PlayerNote>(
      `/api/me/player-notes/${encodeURIComponent(noteId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deletePlayerNote(token: string, noteId: string): Promise<void> {
    return apiRequest<void>(
      `/api/me/player-notes/${encodeURIComponent(noteId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },
};

export const rollsApi = {
  getRolls(token: string): Promise<DiceRoll[]> {
    return apiRequest<DiceRoll[]>('/api/rolls', { token, method: 'GET' });
  },

  createRoll(token: string, payload: CreateRollPayload): Promise<DiceRoll> {
    return apiRequest<DiceRoll>('/api/rolls', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  clearRolls(token: string): Promise<void> {
    return apiRequest<void>('/api/rolls', {
      token,
      method: 'DELETE',
    });
  },
};

export const callApi = {
  getStatus(token: string): Promise<CallStatus> {
    return apiRequest<CallStatus>('/api/call/status', { token, method: 'GET' });
  },

  createToken(token: string): Promise<CallTokenResponse> {
    return apiRequest<CallTokenResponse>('/api/call/token', {
      token,
      method: 'POST',
    });
  },

  updatePresence(
    token: string,
    payload: { inCall: boolean; clientId: string; isRecording?: boolean },
  ): Promise<CallStatus> {
    return apiRequest<CallStatus>('/api/call/presence', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updatePinnedParticipant(
    token: string,
    identity: string | null,
  ): Promise<CallStatus> {
    return apiRequest<CallStatus>('/api/gm/call/pin', {
      token,
      method: 'PATCH',
      body: { identity },
    });
  },
};

export const gmApi = {
  getCharacters(token: string): Promise<GmCharacter[]> {
    return apiRequest<GmCharacter[]>('/api/gm/characters', {
      token,
      method: 'GET',
    });
  },

  createCharacter(
    token: string,
    payload: CreateCharacterPayload,
  ): Promise<GmCharacter> {
    return apiRequest<GmCharacter>('/api/gm/characters', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateCharacter(
    token: string,
    characterId: string,
    payload: UpdateCharacterPayload,
  ): Promise<GmCharacter> {
    return apiRequest<GmCharacter>(
      `/api/gm/characters/${encodeURIComponent(characterId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteCharacter(token: string, characterId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/characters/${encodeURIComponent(characterId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  levelUpCharacter(token: string, characterId: string): Promise<GmCharacter> {
    return apiRequest<GmCharacter>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/level-up`,
      {
        token,
        method: 'POST',
      },
    );
  },

  regenerateToken(token: string, characterId: string): Promise<GmCharacter> {
    return apiRequest<GmCharacter>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/regenerate-token`,
      {
        token,
        method: 'POST',
      },
    );
  },

  uploadAvatar(
    token: string,
    characterId: string,
    file: File,
  ): Promise<GmCharacter> {
    const formData = new FormData();
    formData.append('file', file);

    return apiRequest<GmCharacter>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/avatar`,
      {
        token,
        method: 'POST',
        body: formData,
      },
    );
  },

  createSkill(
    token: string,
    characterId: string,
    payload: CreateSkillPayload,
  ): Promise<Skill> {
    return apiRequest<Skill>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/skills`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateSkill(
    token: string,
    skillId: string,
    payload: UpdateSkillPayload,
  ): Promise<Skill> {
    return apiRequest<Skill>(
      `/api/gm/skills/${encodeURIComponent(skillId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteSkill(token: string, skillId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/skills/${encodeURIComponent(skillId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createSpell(
    token: string,
    characterId: string,
    payload: CreateSpellPayload,
  ): Promise<Spell> {
    return apiRequest<Spell>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/spells`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateSpell(
    token: string,
    spellId: string,
    payload: UpdateSpellPayload,
  ): Promise<Spell> {
    return apiRequest<Spell>(
      `/api/gm/spells/${encodeURIComponent(spellId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteSpell(token: string, spellId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/spells/${encodeURIComponent(spellId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createEffect(
    token: string,
    characterId: string,
    payload: CreateStatusEffectPayload,
  ): Promise<StatusEffect> {
    return apiRequest<StatusEffect>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/effects`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateEffect(
    token: string,
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ): Promise<StatusEffect> {
    return apiRequest<StatusEffect>(
      `/api/gm/effects/${encodeURIComponent(effectId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteEffect(token: string, effectId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/effects/${encodeURIComponent(effectId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createInventoryItem(
    token: string,
    characterId: string,
    payload: CreateInventoryItemPayload,
  ): Promise<InventoryItem> {
    return apiRequest<InventoryItem>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/inventory`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateInventoryItem(
    token: string,
    itemId: string,
    payload: UpdateInventoryItemPayload,
  ): Promise<InventoryItem> {
    return apiRequest<InventoryItem>(
      `/api/gm/inventory/${encodeURIComponent(itemId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteInventoryItem(token: string, itemId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/inventory/${encodeURIComponent(itemId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createNote(
    token: string,
    characterId: string,
    payload: CreateCharacterNotePayload,
  ): Promise<CharacterNote> {
    return apiRequest<CharacterNote>(
      `/api/gm/characters/${encodeURIComponent(characterId)}/notes`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateNote(
    token: string,
    noteId: string,
    payload: UpdateCharacterNotePayload,
  ): Promise<CharacterNote> {
    return apiRequest<CharacterNote>(
      `/api/gm/notes/${encodeURIComponent(noteId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  updateNoteVisibility(
    token: string,
    noteId: string,
    visibility: Visibility,
  ): Promise<CharacterNote> {
    const body: UpdateNoteVisibilityPayload = { visibility };
    return apiRequest<CharacterNote>(
      `/api/gm/notes/${encodeURIComponent(noteId)}/visibility`,
      {
        token,
        method: 'PATCH',
        body,
      },
    );
  },

  deleteNote(token: string, noteId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/notes/${encodeURIComponent(noteId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  getQuests(token: string): Promise<GmQuest[]> {
    return apiRequest<GmQuest[]>('/api/gm/quests', {
      token,
      method: 'GET',
    });
  },

  createQuest(token: string, payload: CreateQuestPayload): Promise<GmQuest> {
    return apiRequest<GmQuest>('/api/gm/quests', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateQuest(
    token: string,
    questId: string,
    payload: UpdateQuestPayload,
  ): Promise<GmQuest> {
    return apiRequest<GmQuest>(
      `/api/gm/quests/${encodeURIComponent(questId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteQuest(token: string, questId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/quests/${encodeURIComponent(questId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  createQuestStep(
    token: string,
    questId: string,
    payload: CreateQuestStepPayload,
  ): Promise<GmQuest['steps'][number]> {
    return apiRequest<GmQuest['steps'][number]>(
      `/api/gm/quests/${encodeURIComponent(questId)}/steps`,
      {
        token,
        method: 'POST',
        body: payload,
      },
    );
  },

  updateQuestStep(
    token: string,
    stepId: string,
    payload: UpdateQuestStepPayload,
  ): Promise<GmQuest['steps'][number]> {
    return apiRequest<GmQuest['steps'][number]>(
      `/api/gm/steps/${encodeURIComponent(stepId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteQuestStep(token: string, stepId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/steps/${encodeURIComponent(stepId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  reorderQuestSteps(
    token: string,
    questId: string,
    stepIds: string[],
  ): Promise<GmQuest['steps']> {
    const body: ReorderQuestStepsPayload = { stepIds };
    return apiRequest<GmQuest['steps']>(
      `/api/gm/quests/${encodeURIComponent(questId)}/steps/reorder`,
      {
        token,
        method: 'PATCH',
        body,
      },
    );
  },

  getRelations(token: string): Promise<Relation[]> {
    return apiRequest<Relation[]>('/api/gm/relations', {
      token,
      method: 'GET',
    });
  },

  createRelation(
    token: string,
    payload: CreateGmRelationPayload,
  ): Promise<Relation> {
    return apiRequest<Relation>('/api/gm/relations', {
      token,
      method: 'POST',
      body: payload,
    });
  },

  updateRelation(
    token: string,
    relationId: string,
    payload: UpdateGmRelationPayload,
  ): Promise<Relation> {
    return apiRequest<Relation>(
      `/api/gm/relations/${encodeURIComponent(relationId)}`,
      {
        token,
        method: 'PATCH',
        body: payload,
      },
    );
  },

  deleteRelation(token: string, relationId: string): Promise<void> {
    return apiRequest<void>(
      `/api/gm/relations/${encodeURIComponent(relationId)}`,
      {
        token,
        method: 'DELETE',
      },
    );
  },

  exportSession(token: string): Promise<SessionSnapshot> {
    return apiRequest<SessionSnapshot>('/api/gm/session/export', {
      token,
      method: 'GET',
    });
  },

  importSession(
    token: string,
    snapshot: SessionSnapshot,
  ): Promise<RestoreSessionResult> {
    return apiRequest<RestoreSessionResult>('/api/gm/session/import', {
      token,
      method: 'POST',
      body: snapshot,
    });
  },
};
