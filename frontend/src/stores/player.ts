import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  ApiForbiddenError,
  ApiUnauthorizedError,
  playerApi,
} from '../services/api';
import { connectSse, type SseConnection } from '../services/sse';
import { useCallStore } from './call';
import { useRollsStore } from './rolls';
import type {
  Character,
  CreateInventoryItemPayload,
  CreatePlayerNotePayload,
  CreatePlayerRelationPayload,
  CreateSkillPayload,
  CreateSpellPayload,
  CreateStatusEffectPayload,
  InventoryItem,
  PartyMember,
  PlayerNote,
  PlayerQuest,
  Relation,
  Skill,
  Spell,
  SseEvent,
  StatName,
  StatusEffect,
  UpdateCharacterPayload,
  UpdateInventoryItemPayload,
  UpdatePlayerNotePayload,
  UpdatePlayerRelationPayload,
  UpdateSkillPayload,
  UpdateSpellPayload,
  UpdateStatusEffectPayload,
} from '../types/api';

export const usePlayerStore = defineStore('player', () => {
  const token = ref<string | null>(null);
  const character = ref<Character | null>(null);
  const party = ref<PartyMember[]>([]);
  const quests = ref<PlayerQuest[]>([]);
  const relations = ref<Relation[]>([]);
  const relationsInitialized = ref(false);
  const loading = ref(false);
  const partyLoading = ref(false);
  const questsLoading = ref(false);
  const relationsLoading = ref(false);
  const refreshing = ref(false);
  const spendingStat = ref(false);
  const noteSubmitting = ref(false);
  const mutating = ref(false);
  const uploadingAvatar = ref(false);
  const accessDenied = ref(false);
  const error = ref<string | null>(null);
  const sseConnected = ref(false);

  let sseConnection: SseConnection | null = null;
  let sessionVersion = 0;

  function disconnectEvents(): void {
    if (sseConnection) {
      sseConnection.close();
      sseConnection = null;
    }
    sseConnected.value = false;
  }

  function handleAccessDenied(): void {
    sessionVersion += 1;
    accessDenied.value = true;
    character.value = null;
    party.value = [];
    quests.value = [];
    relations.value = [];
    relationsInitialized.value = false;
    loading.value = false;
    partyLoading.value = false;
    questsLoading.value = false;
    relationsLoading.value = false;
    refreshing.value = false;
    mutating.value = false;
    uploadingAvatar.value = false;
    error.value = null;
    disconnectEvents();
    useRollsStore().reset();
    void useCallStore().reset();
  }

  function isAuthError(err: unknown): boolean {
    return (
      err instanceof ApiUnauthorizedError || err instanceof ApiForbiddenError
    );
  }

  function toErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error && err.message.trim().length > 0
      ? err.message
      : fallback;
  }

  function handleSseEvent(event: SseEvent): void {
    if (event.type === 'CONNECTED') {
      sseConnected.value = true;
      return;
    }

    if (event.type === 'ACCESS_REVOKED') {
      handleAccessDenied();
      return;
    }

    if (event.type === 'CHARACTER_UPDATED') {
      if (character.value && event.characterId === character.value.id) {
        void loadMe(undefined, { silent: true });
      } else {
        void loadParty({ silent: true });
      }
      return;
    }

    if (event.type === 'QUESTS_UPDATED') {
      void loadQuests({ silent: true });
      return;
    }

    if (event.type === 'RELATIONS_UPDATED') {
      void loadParty({ silent: true });
      if (relationsInitialized.value) {
        void loadRelations({ silent: true });
      }
      return;
    }

    if (event.type === 'ROLLS_UPDATED') {
      useRollsStore().handleSseRollsUpdated(token.value);
      return;
    }

    if (event.type === 'CALL_UPDATED') {
      useCallStore().handleSseCallUpdated(token.value);
      return;
    }

    if (event.type === 'SESSION_RESTORED') {
      void loadMe(undefined, { silent: true });
      void loadParty({ silent: true });
      void loadQuests({ silent: true });
      if (relationsInitialized.value) {
        void loadRelations({ silent: true });
      }
      useRollsStore().handleSseRollsUpdated(token.value);
      useCallStore().handleSseCallUpdated(token.value);
    }
  }

  function connectEvents(nextToken?: string): void {
    const activeToken = nextToken ?? token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      return;
    }

    if (nextToken !== undefined) {
      token.value = nextToken;
    }

    disconnectEvents();
    sseConnection = connectSse({
      token: activeToken,
      onOpen: () => {
        sseConnected.value = true;
      },
      onEvent: handleSseEvent,
      onError: () => {
        sseConnected.value = false;
      },
    });
  }

  async function loadMe(
    nextToken?: string,
    options: { silent?: boolean } = {},
  ): Promise<void> {
    if (nextToken !== undefined) {
      token.value = nextToken;
    }

    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return;
    }

    const isSilent = Boolean(options.silent && character.value !== null);
    if (isSilent) {
      refreshing.value = true;
    } else {
      loading.value = true;
    }
    error.value = null;

    const requestSession = sessionVersion;

    try {
      const data = await playerApi.getMe(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }
      character.value = data;
      accessDenied.value = false;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось загрузить данные персонажа',
        );
      }
    } finally {
      if (requestSession === sessionVersion) {
        loading.value = false;
        refreshing.value = false;
      }
    }
  }

  async function fetchPlayerCollection<T>(
    fetcher: (activeToken: string) => Promise<T[]>,
    target: { value: T[] },
    loadingFlag: { value: boolean },
    fallbackError: string,
    options: { silent?: boolean } = {},
  ): Promise<void> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      return;
    }

    if (!options.silent) {
      loadingFlag.value = true;
    }

    const requestSession = sessionVersion;

    try {
      const data = await fetcher(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }
      target.value = Array.isArray(data) ? data : [];
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, fallbackError);
      }
    } finally {
      if (requestSession === sessionVersion) {
        loadingFlag.value = false;
      }
    }
  }

  async function loadParty(
    options: { silent?: boolean } = {},
  ): Promise<void> {
    await fetchPlayerCollection(
      (activeToken) => playerApi.getParty(activeToken),
      party,
      partyLoading,
      'Не удалось загрузить список партии',
      options,
    );
  }

  async function loadQuests(
    options: { silent?: boolean } = {},
  ): Promise<void> {
    await fetchPlayerCollection(
      (activeToken) => playerApi.getQuests(activeToken),
      quests,
      questsLoading,
      'Не удалось загрузить журнал квестов',
      options,
    );
  }

  async function loadRelations(
    options: { silent?: boolean } = {},
  ): Promise<void> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      return;
    }

    if (!options.silent) {
      relationsLoading.value = true;
    }

    const requestSession = sessionVersion;

    try {
      const data = await playerApi.getRelations(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }
      relations.value = Array.isArray(data) ? data : [];
      relationsInitialized.value = true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось загрузить список отношений',
        );
      }
    } finally {
      if (requestSession === sessionVersion) {
        relationsLoading.value = false;
      }
    }
  }

  async function initSession(nextToken: string): Promise<void> {
    sessionVersion += 1;
    const currentSession = sessionVersion;

    disconnectEvents();
    useRollsStore().reset();
    void useCallStore().reset();
    token.value = nextToken;
    character.value = null;
    party.value = [];
    quests.value = [];
    relations.value = [];
    relationsInitialized.value = false;
    relationsLoading.value = false;
    accessDenied.value = false;
    error.value = null;

    if (!nextToken || nextToken.trim().length === 0) {
      handleAccessDenied();
      return;
    }

    await Promise.all([loadMe(nextToken), loadParty(), loadQuests()]);

    if (currentSession !== sessionVersion) {
      return;
    }

    if (!accessDenied.value && character.value) {
      connectEvents(nextToken);
    }
  }

  async function spendStat(stat: StatName): Promise<boolean> {
    const activeToken = token.value;
    if (
      !activeToken ||
      !character.value ||
      character.value.unspentStatPoints <= 0 ||
      spendingStat.value
    ) {
      return false;
    }

    spendingStat.value = true;
    error.value = null;

    try {
      const updated = await playerApi.spendStat(activeToken, stat);
      if (token.value === activeToken) {
        character.value = updated;
      }
      return true;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось повысить характеристику',
        );
      }
      return false;
    } finally {
      spendingStat.value = false;
    }
  }

  async function createPlayerNote(
    payload: CreatePlayerNotePayload,
  ): Promise<PlayerNote | null> {
    const activeToken = token.value;
    if (!activeToken || !character.value || noteSubmitting.value) {
      return null;
    }

    noteSubmitting.value = true;
    error.value = null;

    try {
      const created = await playerApi.createPlayerNote(activeToken, payload);
      if (character.value && token.value === activeToken) {
        const exists = character.value.playerNotes.some(
          (note) => note.id === created.id,
        );
        if (!exists) {
          character.value = {
            ...character.value,
            playerNotes: [...character.value.playerNotes, created],
          };
        }
      }
      return created;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось создать заметку');
      }
      return null;
    } finally {
      noteSubmitting.value = false;
    }
  }

  async function updatePlayerNote(
    noteId: string,
    payload: UpdatePlayerNotePayload,
  ): Promise<PlayerNote | null> {
    const activeToken = token.value;
    if (!activeToken || !character.value || noteSubmitting.value) {
      return null;
    }

    noteSubmitting.value = true;
    error.value = null;

    try {
      const updated = await playerApi.updatePlayerNote(
        activeToken,
        noteId,
        payload,
      );
      if (character.value && token.value === activeToken) {
        character.value = {
          ...character.value,
          playerNotes: character.value.playerNotes.map((note) =>
            note.id === noteId ? updated : note,
          ),
        };
      }
      return updated;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось обновить заметку');
      }
      return null;
    } finally {
      noteSubmitting.value = false;
    }
  }

  async function deletePlayerNote(noteId: string): Promise<boolean> {
    const activeToken = token.value;
    if (!activeToken || !character.value || noteSubmitting.value) {
      return false;
    }

    noteSubmitting.value = true;
    error.value = null;

    try {
      await playerApi.deletePlayerNote(activeToken, noteId);
      if (character.value && token.value === activeToken) {
        character.value = {
          ...character.value,
          playerNotes: character.value.playerNotes.filter(
            (note) => note.id !== noteId,
          ),
        };
      }
      return true;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось удалить заметку');
      }
      return false;
    } finally {
      noteSubmitting.value = false;
    }
  }

  async function runCharacterMutation<T>(
    fallbackError: string,
    action: (activeToken: string) => Promise<T>,
    onSuccess: (result: T) => void,
  ): Promise<T | null> {
    const activeToken = token.value;
    if (!activeToken || !character.value || mutating.value) {
      return null;
    }

    mutating.value = true;
    error.value = null;

    try {
      const result = await action(activeToken);
      if (character.value && token.value === activeToken) {
        onSuccess(result);
      }
      return result;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, fallbackError);
      }
      return null;
    } finally {
      mutating.value = false;
    }
  }

  async function updateCharacter(
    payload: UpdateCharacterPayload,
  ): Promise<Character | null> {
    return runCharacterMutation(
      'Не удалось сохранить параметры персонажа',
      (activeToken) => playerApi.updateMe(activeToken, payload),
      (updated) => {
        character.value = updated;
      },
    );
  }

  async function levelUp(): Promise<Character | null> {
    return runCharacterMutation(
      'Не удалось повысить уровень персонажа',
      (activeToken) => playerApi.levelUp(activeToken),
      (updated) => {
        character.value = updated;
      },
    );
  }

  async function uploadAvatar(file: File): Promise<Character | null> {
    const activeToken = token.value;
    if (!activeToken || !character.value || uploadingAvatar.value) {
      return null;
    }

    uploadingAvatar.value = true;
    error.value = null;

    try {
      const updated = await playerApi.uploadAvatar(activeToken, file);
      if (token.value === activeToken) {
        character.value = updated;
      }
      return updated;
    } catch (err: unknown) {
      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось загрузить аватар');
      }
      return null;
    } finally {
      uploadingAvatar.value = false;
    }
  }

  async function createSkill(
    payload: CreateSkillPayload,
  ): Promise<Skill | null> {
    return runCharacterMutation(
      'Не удалось создать навык',
      (activeToken) => playerApi.createSkill(activeToken, payload),
      (created) => {
        if (!character.value) return;
        const exists = character.value.skills.some((s) => s.id === created.id);
        if (!exists) {
          character.value = {
            ...character.value,
            skills: [...character.value.skills, created],
          };
        }
      },
    );
  }

  async function updateSkill(
    skillId: string,
    payload: UpdateSkillPayload,
  ): Promise<Skill | null> {
    return runCharacterMutation(
      'Не удалось обновить навык',
      (activeToken) => playerApi.updateSkill(activeToken, skillId, payload),
      (updated) => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          skills: character.value.skills.map((s) =>
            s.id === skillId ? updated : s,
          ),
        };
      },
    );
  }

  async function deleteSkill(skillId: string): Promise<boolean> {
    const result = await runCharacterMutation(
      'Не удалось удалить навык',
      async (activeToken) => {
        await playerApi.deleteSkill(activeToken, skillId);
        return true;
      },
      () => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          skills: character.value.skills.filter((s) => s.id !== skillId),
        };
      },
    );
    return result === true;
  }

  async function createSpell(
    payload: CreateSpellPayload,
  ): Promise<Spell | null> {
    return runCharacterMutation(
      'Не удалось создать заклинание',
      (activeToken) => playerApi.createSpell(activeToken, payload),
      (created) => {
        if (!character.value) return;
        const exists = character.value.spells.some((s) => s.id === created.id);
        if (!exists) {
          character.value = {
            ...character.value,
            spells: [...character.value.spells, created],
          };
        }
      },
    );
  }

  async function updateSpell(
    spellId: string,
    payload: UpdateSpellPayload,
  ): Promise<Spell | null> {
    return runCharacterMutation(
      'Не удалось обновить заклинание',
      (activeToken) => playerApi.updateSpell(activeToken, spellId, payload),
      (updated) => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          spells: character.value.spells.map((s) =>
            s.id === spellId ? updated : s,
          ),
        };
      },
    );
  }

  async function deleteSpell(spellId: string): Promise<boolean> {
    const result = await runCharacterMutation(
      'Не удалось удалить заклинание',
      async (activeToken) => {
        await playerApi.deleteSpell(activeToken, spellId);
        return true;
      },
      () => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          spells: character.value.spells.filter((s) => s.id !== spellId),
        };
      },
    );
    return result === true;
  }

  async function createEffect(
    payload: CreateStatusEffectPayload,
  ): Promise<StatusEffect | null> {
    return runCharacterMutation(
      'Не удалось создать статус-эффект',
      (activeToken) => playerApi.createEffect(activeToken, payload),
      (created) => {
        if (!character.value) return;
        const exists = character.value.statusEffects.some(
          (e) => e.id === created.id,
        );
        if (!exists) {
          character.value = {
            ...character.value,
            statusEffects: [...character.value.statusEffects, created],
          };
        }
      },
    );
  }

  async function updateEffect(
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ): Promise<StatusEffect | null> {
    return runCharacterMutation(
      'Не удалось обновить статус-эффект',
      (activeToken) => playerApi.updateEffect(activeToken, effectId, payload),
      (updated) => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          statusEffects: character.value.statusEffects.map((e) =>
            e.id === effectId ? updated : e,
          ),
        };
      },
    );
  }

  async function deleteEffect(effectId: string): Promise<boolean> {
    const result = await runCharacterMutation(
      'Не удалось удалить статус-эффект',
      async (activeToken) => {
        await playerApi.deleteEffect(activeToken, effectId);
        return true;
      },
      () => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          statusEffects: character.value.statusEffects.filter(
            (e) => e.id !== effectId,
          ),
        };
      },
    );
    return result === true;
  }

  async function createInventoryItem(
    payload: CreateInventoryItemPayload,
  ): Promise<InventoryItem | null> {
    return runCharacterMutation(
      'Не удалось добавить предмет',
      (activeToken) => playerApi.createInventoryItem(activeToken, payload),
      (created) => {
        if (!character.value) return;
        const exists = character.value.inventory.some(
          (i) => i.id === created.id,
        );
        if (!exists) {
          character.value = {
            ...character.value,
            inventory: [...character.value.inventory, created],
          };
        }
      },
    );
  }

  async function updateInventoryItem(
    itemId: string,
    payload: UpdateInventoryItemPayload,
  ): Promise<InventoryItem | null> {
    return runCharacterMutation(
      'Не удалось обновить предмет',
      (activeToken) =>
        playerApi.updateInventoryItem(activeToken, itemId, payload),
      (updated) => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          inventory: character.value.inventory.map((i) =>
            i.id === itemId ? updated : i,
          ),
        };
      },
    );
  }

  async function deleteInventoryItem(itemId: string): Promise<boolean> {
    const result = await runCharacterMutation(
      'Не удалось удалить предмет',
      async (activeToken) => {
        await playerApi.deleteInventoryItem(activeToken, itemId);
        return true;
      },
      () => {
        if (!character.value) return;
        character.value = {
          ...character.value,
          inventory: character.value.inventory.filter((i) => i.id !== itemId),
        };
      },
    );
    return result === true;
  }

  async function createRelation(
    payload: CreatePlayerRelationPayload,
  ): Promise<Relation | null> {
    return runCharacterMutation(
      'Не удалось добавить отношение',
      (activeToken) => playerApi.createRelation(activeToken, payload),
      (created) => {
        relations.value = [...relations.value, created];
        relationsInitialized.value = true;
      },
    );
  }

  async function updateRelation(
    relationId: string,
    payload: UpdatePlayerRelationPayload,
  ): Promise<Relation | null> {
    return runCharacterMutation(
      'Не удалось обновить отношение',
      (activeToken) =>
        playerApi.updateRelation(activeToken, relationId, payload),
      (updated) => {
        relations.value = relations.value.map((rel) =>
          rel.id === relationId ? updated : rel,
        );
      },
    );
  }

  async function deleteRelation(relationId: string): Promise<boolean> {
    const result = await runCharacterMutation(
      'Не удалось удалить отношение',
      async (activeToken) => {
        await playerApi.deleteRelation(activeToken, relationId);
        return true;
      },
      () => {
        relations.value = relations.value.filter(
          (rel) => rel.id !== relationId,
        );
      },
    );
    return result === true;
  }

  function clearError(): void {
    error.value = null;
  }

  function reset(): void {
    sessionVersion += 1;
    disconnectEvents();
    token.value = null;
    character.value = null;
    party.value = [];
    quests.value = [];
    relations.value = [];
    relationsInitialized.value = false;
    loading.value = false;
    partyLoading.value = false;
    questsLoading.value = false;
    relationsLoading.value = false;
    refreshing.value = false;
    spendingStat.value = false;
    noteSubmitting.value = false;
    mutating.value = false;
    uploadingAvatar.value = false;
    accessDenied.value = false;
    error.value = null;
  }

  return {
    token,
    character,
    party,
    quests,
    relations,
    relationsInitialized,
    loading,
    partyLoading,
    questsLoading,
    relationsLoading,
    refreshing,
    spendingStat,
    noteSubmitting,
    mutating,
    uploadingAvatar,
    accessDenied,
    error,
    sseConnected,
    loadMe,
    loadParty,
    loadQuests,
    loadRelations,
    initSession,
    connectEvents,
    disconnectEvents,
    spendStat,
    updateCharacter,
    levelUp,
    uploadAvatar,
    createSkill,
    updateSkill,
    deleteSkill,
    createSpell,
    updateSpell,
    deleteSpell,
    createEffect,
    updateEffect,
    deleteEffect,
    createInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    createPlayerNote,
    updatePlayerNote,
    deletePlayerNote,
    createRelation,
    updateRelation,
    deleteRelation,
    clearError,
    reset,
  };
});
