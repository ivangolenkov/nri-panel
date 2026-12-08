import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  ApiForbiddenError,
  ApiUnauthorizedError,
  playerApi,
} from '../services/api';
import { connectSse, type SseConnection } from '../services/sse';
import type {
  Character,
  CreatePlayerNotePayload,
  PartyMember,
  PlayerNote,
  PlayerQuest,
  SseEvent,
  StatName,
  UpdatePlayerNotePayload,
} from '../types/api';

export const usePlayerStore = defineStore('player', () => {
  const token = ref<string | null>(null);
  const character = ref<Character | null>(null);
  const party = ref<PartyMember[]>([]);
  const quests = ref<PlayerQuest[]>([]);
  const loading = ref(false);
  const partyLoading = ref(false);
  const questsLoading = ref(false);
  const refreshing = ref(false);
  const spendingStat = ref(false);
  const noteSubmitting = ref(false);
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
    loading.value = false;
    partyLoading.value = false;
    questsLoading.value = false;
    refreshing.value = false;
    error.value = null;
    disconnectEvents();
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

  async function initSession(nextToken: string): Promise<void> {
    sessionVersion += 1;
    const currentSession = sessionVersion;

    disconnectEvents();
    token.value = nextToken;
    character.value = null;
    party.value = [];
    quests.value = [];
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
    loading.value = false;
    partyLoading.value = false;
    questsLoading.value = false;
    refreshing.value = false;
    spendingStat.value = false;
    noteSubmitting.value = false;
    accessDenied.value = false;
    error.value = null;
  }

  return {
    token,
    character,
    party,
    quests,
    loading,
    partyLoading,
    questsLoading,
    refreshing,
    spendingStat,
    noteSubmitting,
    accessDenied,
    error,
    sseConnected,
    loadMe,
    loadParty,
    loadQuests,
    initSession,
    connectEvents,
    disconnectEvents,
    spendStat,
    createPlayerNote,
    updatePlayerNote,
    deletePlayerNote,
    clearError,
    reset,
  };
});
