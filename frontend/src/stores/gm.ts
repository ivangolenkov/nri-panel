import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  ApiForbiddenError,
  ApiUnauthorizedError,
  gmApi,
} from '../services/api';
import { connectSse, type SseConnection } from '../services/sse';
import { useCallStore } from './call';
import { useRollsStore } from './rolls';
import type {
  CharacterNote,
  CreateCharacterNotePayload,
  CreateCharacterPayload,
  CreateGmRelationPayload,
  CreateInventoryItemPayload,
  CreateQuestPayload,
  CreateQuestStepPayload,
  CreateSkillPayload,
  CreateSpellPayload,
  CreateStatusEffectPayload,
  GmCharacter,
  GmQuest,
  GmQuestStep,
  InventoryItem,
  Relation,
  RestoreSessionResult,
  SessionSnapshot,
  Skill,
  Spell,
  SseEvent,
  StatusEffect,
  UpdateCharacterNotePayload,
  UpdateCharacterPayload,
  UpdateGmRelationPayload,
  UpdateInventoryItemPayload,
  UpdateQuestPayload,
  UpdateQuestStepPayload,
  UpdateSkillPayload,
  UpdateSpellPayload,
  UpdateStatusEffectPayload,
  Visibility,
} from '../types/api';

type CharacterCollectionKey =
  | 'skills'
  | 'spells'
  | 'statusEffects'
  | 'inventory'
  | 'notes';

export const useGmStore = defineStore('gm', () => {
  const token = ref<string | null>(null);
  const characters = ref<GmCharacter[]>([]);
  const selectedCharacterId = ref<string | null>(null);
  const quests = ref<GmQuest[]>([]);
  const selectedQuestId = ref<string | null>(null);
  const relations = ref<Relation[]>([]);
  const initialized = ref(false);
  const loading = ref(false);
  const refreshing = ref(false);
  const questsInitialized = ref(false);
  const questsLoading = ref(false);
  const questsRefreshing = ref(false);
  const relationsInitialized = ref(false);
  const relationsLoading = ref(false);
  const relationsRefreshing = ref(false);
  const mutating = ref(false);
  const uploadingAvatar = ref(false);
  const exportingSession = ref(false);
  const importingSession = ref(false);
  const accessDenied = ref(false);
  const error = ref<string | null>(null);
  const sseConnected = ref(false);

  let sseConnection: SseConnection | null = null;
  let sessionVersion = 0;

  const selectedCharacter = computed<GmCharacter | null>(() => {
    if (characters.value.length === 0) {
      return null;
    }
    return (
      characters.value.find((char) => char.id === selectedCharacterId.value) ??
      characters.value[0] ??
      null
    );
  });

  const selectedQuest = computed<GmQuest | null>(() => {
    if (quests.value.length === 0) {
      return null;
    }
    return (
      quests.value.find((quest) => quest.id === selectedQuestId.value) ??
      quests.value[0] ??
      null
    );
  });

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

  function disconnectEvents(): void {
    if (sseConnection) {
      sseConnection.close();
      sseConnection = null;
    }
    sseConnected.value = false;
  }

  function syncSelectedCharacter(): void {
    if (characters.value.length === 0) {
      selectedCharacterId.value = null;
      return;
    }
    const stillExists = characters.value.some(
      (char) => char.id === selectedCharacterId.value,
    );
    if (!stillExists) {
      selectedCharacterId.value = characters.value[0]?.id ?? null;
    }
  }

  function syncSelectedQuest(): void {
    if (quests.value.length === 0) {
      selectedQuestId.value = null;
      return;
    }
    const stillExists = quests.value.some(
      (quest) => quest.id === selectedQuestId.value,
    );
    if (!stillExists) {
      selectedQuestId.value = quests.value[0]?.id ?? null;
    }
  }

  function handleAccessDenied(): void {
    sessionVersion += 1;
    accessDenied.value = true;
    characters.value = [];
    selectedCharacterId.value = null;
    quests.value = [];
    selectedQuestId.value = null;
    relations.value = [];
    initialized.value = false;
    loading.value = false;
    refreshing.value = false;
    questsInitialized.value = false;
    questsLoading.value = false;
    questsRefreshing.value = false;
    relationsInitialized.value = false;
    relationsLoading.value = false;
    relationsRefreshing.value = false;
    mutating.value = false;
    uploadingAvatar.value = false;
    exportingSession.value = false;
    importingSession.value = false;
    error.value = null;
    disconnectEvents();
    useRollsStore().reset();
    void useCallStore().reset();
  }

  function sortQuestSteps(steps: GmQuestStep[]): GmQuestStep[] {
    return [...steps].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    );
  }

  function normalizeQuest(quest: GmQuest): GmQuest {
    return {
      ...quest,
      characterIds: Array.isArray(quest.characterIds) ? quest.characterIds : [],
      steps: sortQuestSteps(Array.isArray(quest.steps) ? quest.steps : []),
    };
  }

  function upsertQuest(updated: GmQuest, prependIfNew = false): void {
    const normalized = normalizeQuest(updated);
    const exists = quests.value.some((quest) => quest.id === normalized.id);
    if (exists) {
      quests.value = quests.value.map((quest) =>
        quest.id === normalized.id ? normalized : quest,
      );
    } else if (prependIfNew) {
      quests.value = [normalized, ...quests.value];
    } else {
      quests.value = [...quests.value, normalized];
    }
  }

  function upsertCharacter(updated: GmCharacter): void {
    const exists = characters.value.some((char) => char.id === updated.id);
    if (exists) {
      characters.value = characters.value.map((char) =>
        char.id === updated.id ? updated : char,
      );
    } else {
      characters.value = [...characters.value, updated];
    }
  }

  function upsertCollectionItem<K extends CharacterCollectionKey>(
    characterId: string,
    key: K,
    nextItem: GmCharacter[K][number],
  ): void {
    characters.value = characters.value.map((char) => {
      if (char.id !== characterId) {
        return char;
      }
      const list = char[key] as Array<{ id: string }>;
      const exists = list.some((entry) => entry.id === nextItem.id);
      const updatedList = exists
        ? list.map((entry) => (entry.id === nextItem.id ? nextItem : entry))
        : [...list, nextItem];
      return {
        ...char,
        [key]: updatedList,
      };
    });
  }

  function removeCollectionItem<K extends CharacterCollectionKey>(
    characterId: string,
    key: K,
    itemId: string,
  ): void {
    characters.value = characters.value.map((char) => {
      if (char.id !== characterId) {
        return char;
      }
      const list = char[key] as Array<{ id: string }>;
      return {
        ...char,
        [key]: list.filter((entry) => entry.id !== itemId),
      };
    });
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
      void loadCharacters(undefined, { silent: true });
      return;
    }

    if (event.type === 'QUESTS_UPDATED') {
      void loadQuests(undefined, { silent: true });
      return;
    }

    if (event.type === 'RELATIONS_UPDATED') {
      if (relationsInitialized.value) {
        void loadRelations(undefined, { silent: true });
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
      void loadCharacters(undefined, { silent: true });
      if (questsInitialized.value) {
        void loadQuests(undefined, { silent: true });
      }
      if (relationsInitialized.value) {
        void loadRelations(undefined, { silent: true });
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

  async function loadCharacters(
    nextToken?: string,
    options: { silent?: boolean } = {},
  ): Promise<boolean> {
    if (nextToken !== undefined) {
      token.value = nextToken;
    }

    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return false;
    }

    const isSilent = Boolean(options.silent && initialized.value);
    if (isSilent) {
      refreshing.value = true;
    } else {
      loading.value = true;
    }
    error.value = null;

    const requestSession = sessionVersion;

    try {
      const data = await gmApi.getCharacters(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }
      characters.value = Array.isArray(data) ? data : [];
      initialized.value = true;
      accessDenied.value = false;
      syncSelectedCharacter();
      return true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось загрузить список персонажей',
        );
      }
      return false;
    } finally {
      if (requestSession === sessionVersion) {
        loading.value = false;
        refreshing.value = false;
      }
    }
  }

  async function loadQuests(
    nextToken?: string,
    options: { silent?: boolean } = {},
  ): Promise<boolean> {
    if (nextToken !== undefined) {
      token.value = nextToken;
    }

    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return false;
    }

    const isSilent = Boolean(options.silent && questsInitialized.value);
    if (isSilent) {
      questsRefreshing.value = true;
    } else {
      questsLoading.value = true;
    }
    error.value = null;

    const requestSession = sessionVersion;

    try {
      const data = await gmApi.getQuests(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }
      quests.value = Array.isArray(data) ? data.map(normalizeQuest) : [];
      questsInitialized.value = true;
      accessDenied.value = false;
      syncSelectedQuest();
      return true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось загрузить список квестов');
      }
      return false;
    } finally {
      if (requestSession === sessionVersion) {
        questsLoading.value = false;
        questsRefreshing.value = false;
      }
    }
  }

  async function loadRelations(
    nextToken?: string,
    options: { silent?: boolean } = {},
  ): Promise<boolean> {
    if (nextToken !== undefined) {
      token.value = nextToken;
    }

    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return false;
    }

    const isSilent = Boolean(options.silent && relationsInitialized.value);
    if (isSilent) {
      relationsRefreshing.value = true;
    } else {
      relationsLoading.value = true;
    }
    error.value = null;

    const requestSession = sessionVersion;

    try {
      const data = await gmApi.getRelations(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }
      relations.value = Array.isArray(data) ? data : [];
      relationsInitialized.value = true;
      accessDenied.value = false;
      return true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось загрузить список отношений',
        );
      }
      return false;
    } finally {
      if (requestSession === sessionVersion) {
        relationsLoading.value = false;
        relationsRefreshing.value = false;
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
    characters.value = [];
    selectedCharacterId.value = null;
    quests.value = [];
    selectedQuestId.value = null;
    relations.value = [];
    initialized.value = false;
    questsInitialized.value = false;
    questsLoading.value = false;
    questsRefreshing.value = false;
    relationsInitialized.value = false;
    relationsLoading.value = false;
    relationsRefreshing.value = false;
    accessDenied.value = false;
    error.value = null;

    if (!nextToken || nextToken.trim().length === 0) {
      handleAccessDenied();
      return;
    }

    const loaded = await loadCharacters(nextToken);
    if (currentSession !== sessionVersion) {
      return;
    }

    if (loaded && !accessDenied.value) {
      connectEvents(nextToken);
    }
  }

  function selectCharacter(characterId: string): void {
    selectedCharacterId.value = characterId;
  }

  function selectQuest(questId: string): void {
    selectedQuestId.value = questId;
  }

  async function runGmAction<T>(
    action: (activeToken: string) => Promise<T>,
    fallbackError: string,
  ): Promise<T | null> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return null;
    }

    const requestSession = sessionVersion;
    mutating.value = true;
    error.value = null;

    try {
      const result = await action(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }
      return result;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, fallbackError);
      }
      return null;
    } finally {
      if (requestSession === sessionVersion) {
        mutating.value = false;
      }
    }
  }

  async function createCharacter(
    payload: CreateCharacterPayload,
  ): Promise<GmCharacter | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createCharacter(activeToken, payload),
      'Не удалось создать персонажа',
    );
    if (created) {
      upsertCharacter(created);
      selectedCharacterId.value = created.id;
    }
    return created;
  }

  async function updateCharacter(
    characterId: string,
    payload: UpdateCharacterPayload,
  ): Promise<GmCharacter | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateCharacter(activeToken, characterId, payload),
      'Не удалось обновить персонажа',
    );
    if (updated) {
      upsertCharacter(updated);
    }
    return updated;
  }

  async function levelUpCharacter(
    characterId: string,
  ): Promise<GmCharacter | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.levelUpCharacter(activeToken, characterId),
      'Не удалось повысить уровень персонажа',
    );
    if (updated) {
      upsertCharacter(updated);
    }
    return updated;
  }

  async function regenerateToken(
    characterId: string,
  ): Promise<GmCharacter | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.regenerateToken(activeToken, characterId),
      'Не удалось перевыпустить токен игрока',
    );
    if (updated) {
      upsertCharacter(updated);
    }
    return updated;
  }

  async function uploadAvatar(
    characterId: string,
    file: File,
  ): Promise<GmCharacter | null> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return null;
    }

    const requestSession = sessionVersion;
    uploadingAvatar.value = true;
    error.value = null;

    try {
      const updated = await gmApi.uploadAvatar(activeToken, characterId, file);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }
      upsertCharacter(updated);
      return updated;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось загрузить аватар');
      }
      return null;
    } finally {
      if (requestSession === sessionVersion) {
        uploadingAvatar.value = false;
      }
    }
  }

  async function deleteCharacter(characterId: string): Promise<boolean> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return false;
    }

    const requestSession = sessionVersion;
    mutating.value = true;
    error.value = null;

    try {
      await gmApi.deleteCharacter(activeToken, characterId);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }
      characters.value = characters.value.filter(
        (char) => char.id !== characterId,
      );
      quests.value = quests.value.map((quest) => ({
        ...quest,
        characterIds: quest.characterIds.filter((id) => id !== characterId),
      }));
      syncSelectedCharacter();
      return true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, 'Не удалось удалить персонажа');
      }
      return false;
    } finally {
      if (requestSession === sessionVersion) {
        mutating.value = false;
      }
    }
  }

  async function deleteCollectionEntry<K extends CharacterCollectionKey>(
    characterId: string,
    key: K,
    itemId: string,
    request: (activeToken: string) => Promise<void>,
    fallbackError: string,
  ): Promise<boolean> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return false;
    }

    const requestSession = sessionVersion;
    mutating.value = true;
    error.value = null;

    try {
      await request(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }
      removeCollectionItem(characterId, key, itemId);
      return true;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return false;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(err, fallbackError);
      }
      return false;
    } finally {
      if (requestSession === sessionVersion) {
        mutating.value = false;
      }
    }
  }

  async function createSkill(
    characterId: string,
    payload: CreateSkillPayload,
  ): Promise<Skill | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createSkill(activeToken, characterId, payload),
      'Не удалось добавить навык',
    );
    if (created) {
      upsertCollectionItem(characterId, 'skills', created);
    }
    return created;
  }

  async function updateSkill(
    characterId: string,
    skillId: string,
    payload: UpdateSkillPayload,
  ): Promise<Skill | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateSkill(activeToken, skillId, payload),
      'Не удалось обновить навык',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'skills', updated);
    }
    return updated;
  }

  async function deleteSkill(
    characterId: string,
    skillId: string,
  ): Promise<boolean> {
    return deleteCollectionEntry(
      characterId,
      'skills',
      skillId,
      (activeToken) => gmApi.deleteSkill(activeToken, skillId),
      'Не удалось удалить навык',
    );
  }

  async function createSpell(
    characterId: string,
    payload: CreateSpellPayload,
  ): Promise<Spell | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createSpell(activeToken, characterId, payload),
      'Не удалось добавить заклинание',
    );
    if (created) {
      upsertCollectionItem(characterId, 'spells', created);
    }
    return created;
  }

  async function updateSpell(
    characterId: string,
    spellId: string,
    payload: UpdateSpellPayload,
  ): Promise<Spell | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateSpell(activeToken, spellId, payload),
      'Не удалось обновить заклинание',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'spells', updated);
    }
    return updated;
  }

  async function deleteSpell(
    characterId: string,
    spellId: string,
  ): Promise<boolean> {
    return deleteCollectionEntry(
      characterId,
      'spells',
      spellId,
      (activeToken) => gmApi.deleteSpell(activeToken, spellId),
      'Не удалось удалить заклинание',
    );
  }

  async function createEffect(
    characterId: string,
    payload: CreateStatusEffectPayload,
  ): Promise<StatusEffect | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createEffect(activeToken, characterId, payload),
      'Не удалось добавить статус-эффект',
    );
    if (created) {
      upsertCollectionItem(characterId, 'statusEffects', created);
    }
    return created;
  }

  async function updateEffect(
    characterId: string,
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ): Promise<StatusEffect | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateEffect(activeToken, effectId, payload),
      'Не удалось обновить статус-эффект',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'statusEffects', updated);
    }
    return updated;
  }

  async function deleteEffect(
    characterId: string,
    effectId: string,
  ): Promise<boolean> {
    return deleteCollectionEntry(
      characterId,
      'statusEffects',
      effectId,
      (activeToken) => gmApi.deleteEffect(activeToken, effectId),
      'Не удалось удалить статус-эффект',
    );
  }

  async function createInventoryItem(
    characterId: string,
    payload: CreateInventoryItemPayload,
  ): Promise<InventoryItem | null> {
    const created = await runGmAction(
      (activeToken) =>
        gmApi.createInventoryItem(activeToken, characterId, payload),
      'Не удалось добавить предмет',
    );
    if (created) {
      upsertCollectionItem(characterId, 'inventory', created);
    }
    return created;
  }

  async function updateInventoryItem(
    characterId: string,
    itemId: string,
    payload: UpdateInventoryItemPayload,
  ): Promise<InventoryItem | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateInventoryItem(activeToken, itemId, payload),
      'Не удалось обновить предмет',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'inventory', updated);
    }
    return updated;
  }

  async function deleteInventoryItem(
    characterId: string,
    itemId: string,
  ): Promise<boolean> {
    return deleteCollectionEntry(
      characterId,
      'inventory',
      itemId,
      (activeToken) => gmApi.deleteInventoryItem(activeToken, itemId),
      'Не удалось удалить предмет',
    );
  }

  async function createNote(
    characterId: string,
    payload: CreateCharacterNotePayload,
  ): Promise<CharacterNote | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createNote(activeToken, characterId, payload),
      'Не удалось создать заметку',
    );
    if (created) {
      upsertCollectionItem(characterId, 'notes', created);
    }
    return created;
  }

  async function updateNote(
    characterId: string,
    noteId: string,
    payload: UpdateCharacterNotePayload,
  ): Promise<CharacterNote | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateNote(activeToken, noteId, payload),
      'Не удалось обновить заметку',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'notes', updated);
    }
    return updated;
  }

  async function updateNoteVisibility(
    characterId: string,
    noteId: string,
    visibility: Visibility,
  ): Promise<CharacterNote | null> {
    const updated = await runGmAction(
      (activeToken) =>
        gmApi.updateNoteVisibility(activeToken, noteId, visibility),
      'Не удалось изменить видимость заметки',
    );
    if (updated) {
      upsertCollectionItem(characterId, 'notes', updated);
    }
    return updated;
  }

  async function deleteNote(
    characterId: string,
    noteId: string,
  ): Promise<boolean> {
    return deleteCollectionEntry(
      characterId,
      'notes',
      noteId,
      (activeToken) => gmApi.deleteNote(activeToken, noteId),
      'Не удалось удалить заметку',
    );
  }

  async function createQuest(
    payload: CreateQuestPayload,
  ): Promise<GmQuest | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createQuest(activeToken, payload),
      'Не удалось создать квест',
    );
    if (created) {
      upsertQuest(created, true);
      selectedQuestId.value = created.id;
    }
    return created;
  }

  async function updateQuest(
    questId: string,
    payload: UpdateQuestPayload,
  ): Promise<GmQuest | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateQuest(activeToken, questId, payload),
      'Не удалось обновить квест',
    );
    if (updated) {
      upsertQuest(updated);
    }
    return updated;
  }

  async function deleteQuest(questId: string): Promise<boolean> {
    const deleted = await runGmAction(async (activeToken) => {
      await gmApi.deleteQuest(activeToken, questId);
      return true;
    }, 'Не удалось удалить квест');

    if (!deleted) {
      return false;
    }

    quests.value = quests.value.filter((quest) => quest.id !== questId);
    syncSelectedQuest();
    return true;
  }

  async function createQuestStep(
    questId: string,
    payload: CreateQuestStepPayload,
  ): Promise<GmQuestStep | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createQuestStep(activeToken, questId, payload),
      'Не удалось добавить шаг квеста',
    );
    if (created) {
      quests.value = quests.value.map((quest) => {
        if (quest.id !== questId) {
          return quest;
        }
        const exists = quest.steps.some((step) => step.id === created.id);
        const nextSteps = exists
          ? quest.steps.map((step) => (step.id === created.id ? created : step))
          : [...quest.steps, created];
        return {
          ...quest,
          steps: sortQuestSteps(nextSteps),
        };
      });
    }
    return created;
  }

  async function updateQuestStep(
    questId: string,
    stepId: string,
    payload: UpdateQuestStepPayload,
  ): Promise<GmQuestStep | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateQuestStep(activeToken, stepId, payload),
      'Не удалось обновить шаг квеста',
    );
    if (updated) {
      quests.value = quests.value.map((quest) => {
        if (quest.id !== questId) {
          return quest;
        }
        const nextSteps = quest.steps.map((step) =>
          step.id === updated.id ? updated : step,
        );
        return {
          ...quest,
          steps: sortQuestSteps(nextSteps),
        };
      });
    }
    return updated;
  }

  async function deleteQuestStep(
    questId: string,
    stepId: string,
  ): Promise<boolean> {
    const deleted = await runGmAction(async (activeToken) => {
      await gmApi.deleteQuestStep(activeToken, stepId);
      return true;
    }, 'Не удалось удалить шаг квеста');

    if (!deleted) {
      return false;
    }

    quests.value = quests.value.map((quest) =>
      quest.id === questId
        ? {
            ...quest,
            steps: quest.steps.filter((step) => step.id !== stepId),
          }
        : quest,
    );
    return true;
  }

  async function reorderQuestSteps(
    questId: string,
    stepIds: string[],
  ): Promise<GmQuestStep[] | null> {
    const reordered = await runGmAction(
      (activeToken) => gmApi.reorderQuestSteps(activeToken, questId, stepIds),
      'Не удалось изменить порядок шагов',
    );
    if (reordered) {
      quests.value = quests.value.map((quest) =>
        quest.id === questId
          ? {
              ...quest,
              steps: sortQuestSteps(reordered),
            }
          : quest,
      );
    }
    return reordered;
  }

  async function exportSession(): Promise<SessionSnapshot | null> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return null;
    }

    const requestSession = sessionVersion;
    exportingSession.value = true;
    error.value = null;

    try {
      const snapshot = await gmApi.exportSession(activeToken);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }
      return snapshot;
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return null;
      }

      if (isAuthError(err)) {
        handleAccessDenied();
      } else {
        error.value = toErrorMessage(
          err,
          'Не удалось экспортировать сессию в JSON',
        );
      }
      return null;
    } finally {
      if (requestSession === sessionVersion) {
        exportingSession.value = false;
      }
    }
  }

  async function importSession(
    snapshot: SessionSnapshot,
  ): Promise<{ result: RestoreSessionResult | null; errorMessage: string | null }> {
    const activeToken = token.value;
    if (!activeToken || activeToken.trim().length === 0) {
      handleAccessDenied();
      return { result: null, errorMessage: 'Доступ не авторизован' };
    }

    const requestSession = sessionVersion;
    importingSession.value = true;
    error.value = null;

    try {
      const result = await gmApi.importSession(activeToken, snapshot);
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return { result: null, errorMessage: null };
      }

      await loadCharacters(activeToken, { silent: true });
      if (questsInitialized.value) {
        await loadQuests(activeToken, { silent: true });
      }
      if (relationsInitialized.value) {
        await loadRelations(activeToken, { silent: true });
      }
      const rollsStore = useRollsStore();
      if (rollsStore.loaded || rollsStore.drawerOpen) {
        await rollsStore.loadRolls(activeToken, { silent: true });
      }

      return { result, errorMessage: null };
    } catch (err: unknown) {
      if (
        requestSession !== sessionVersion ||
        token.value !== activeToken
      ) {
        return { result: null, errorMessage: null };
      }

      if (isAuthError(err)) {
        handleAccessDenied();
        return { result: null, errorMessage: 'Доступ не авторизован' };
      }

      const message = toErrorMessage(
        err,
        'Не удалось восстановить сессию из JSON',
      );
      return { result: null, errorMessage: message };
    } finally {
      if (requestSession === sessionVersion) {
        importingSession.value = false;
      }
    }
  }

  async function createRelation(
    payload: CreateGmRelationPayload,
  ): Promise<Relation | null> {
    const created = await runGmAction(
      (activeToken) => gmApi.createRelation(activeToken, payload),
      'Не удалось создать отношение',
    );
    if (created) {
      relations.value = [...relations.value, created];
      relationsInitialized.value = true;
    }
    return created;
  }

  async function updateRelation(
    relationId: string,
    payload: UpdateGmRelationPayload,
  ): Promise<Relation | null> {
    const updated = await runGmAction(
      (activeToken) => gmApi.updateRelation(activeToken, relationId, payload),
      'Не удалось обновить отношение',
    );
    if (updated) {
      relations.value = relations.value.map((rel) =>
        rel.id === relationId ? updated : rel,
      );
    }
    return updated;
  }

  async function deleteRelation(relationId: string): Promise<boolean> {
    const deleted = await runGmAction(
      async (activeToken) => {
        await gmApi.deleteRelation(activeToken, relationId);
        return true;
      },
      'Не удалось удалить отношение',
    );
    if (deleted) {
      relations.value = relations.value.filter((rel) => rel.id !== relationId);
      return true;
    }
    return false;
  }

  function clearError(): void {
    error.value = null;
  }

  function reset(): void {
    sessionVersion += 1;
    disconnectEvents();
    token.value = null;
    characters.value = [];
    selectedCharacterId.value = null;
    quests.value = [];
    selectedQuestId.value = null;
    relations.value = [];
    initialized.value = false;
    loading.value = false;
    refreshing.value = false;
    questsInitialized.value = false;
    questsLoading.value = false;
    questsRefreshing.value = false;
    relationsInitialized.value = false;
    relationsLoading.value = false;
    relationsRefreshing.value = false;
    mutating.value = false;
    uploadingAvatar.value = false;
    exportingSession.value = false;
    importingSession.value = false;
    accessDenied.value = false;
    error.value = null;
  }

  return {
    token,
    characters,
    selectedCharacterId,
    selectedCharacter,
    quests,
    selectedQuestId,
    selectedQuest,
    relations,
    initialized,
    loading,
    refreshing,
    questsInitialized,
    questsLoading,
    questsRefreshing,
    relationsInitialized,
    relationsLoading,
    relationsRefreshing,
    mutating,
    uploadingAvatar,
    exportingSession,
    importingSession,
    accessDenied,
    error,
    sseConnected,
    initSession,
    loadCharacters,
    loadQuests,
    loadRelations,
    connectEvents,
    disconnectEvents,
    selectCharacter,
    selectQuest,
    createCharacter,
    updateCharacter,
    levelUpCharacter,
    regenerateToken,
    uploadAvatar,
    deleteCharacter,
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
    createNote,
    updateNote,
    updateNoteVisibility,
    deleteNote,
    createQuest,
    updateQuest,
    deleteQuest,
    createQuestStep,
    updateQuestStep,
    deleteQuestStep,
    reorderQuestSteps,
    createRelation,
    updateRelation,
    deleteRelation,
    exportSession,
    importSession,
    clearError,
    reset,
  };
});
