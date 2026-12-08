import { defineStore } from 'pinia';
import { ref } from 'vue';
import { rollsApi } from '../services/api';
import type { CreateRollPayload, DiceRoll } from '../types/api';

export const useRollsStore = defineStore('rolls', () => {
  const rolls = ref<DiceRoll[]>([]);
  const drawerOpen = ref(false);
  const loading = ref(false);
  const submitting = ref(false);
  const clearing = ref(false);
  const loaded = ref(false);
  const unreadCount = ref(0);
  const error = ref<string | null>(null);

  let activeSessionToken: string | null = null;
  let sessionVersion = 0;

  function toErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error && err.message.trim().length > 0
      ? err.message
      : fallback;
  }

  async function loadRolls(
    token: string,
    options: { silent?: boolean } = {},
  ): Promise<void> {
    if (!token || token.trim().length === 0) {
      return;
    }

    activeSessionToken = token;
    const currentVersion = sessionVersion;

    if (!options.silent) {
      loading.value = true;
    }
    error.value = null;

    try {
      const data = await rollsApi.getRolls(token);
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return;
      }
      rolls.value = Array.isArray(data) ? data : [];
      loaded.value = true;
    } catch (err: unknown) {
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return;
      }
      error.value = toErrorMessage(
        err,
        'Не удалось загрузить историю бросков',
      );
    } finally {
      if (currentVersion === sessionVersion) {
        loading.value = false;
      }
    }
  }

  async function openDrawer(token: string): Promise<void> {
    drawerOpen.value = true;
    unreadCount.value = 0;
    await loadRolls(token, { silent: loaded.value && rolls.value.length > 0 });
  }

  function closeDrawer(): void {
    drawerOpen.value = false;
  }

  function handleSseRollsUpdated(token: string | null): void {
    if (!token) {
      return;
    }
    if (drawerOpen.value) {
      void loadRolls(token, { silent: true });
    } else {
      unreadCount.value += 1;
    }
  }

  async function createRoll(
    token: string,
    payload: CreateRollPayload,
  ): Promise<DiceRoll | null> {
    if (!token || submitting.value) {
      return null;
    }

    activeSessionToken = token;
    const currentVersion = sessionVersion;
    submitting.value = true;
    error.value = null;

    try {
      const created = await rollsApi.createRoll(token, payload);
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return null;
      }
      const exists = rolls.value.some((entry) => entry.id === created.id);
      if (!exists) {
        rolls.value = [created, ...rolls.value].slice(0, 100);
      }
      loaded.value = true;
      return created;
    } catch (err: unknown) {
      if (currentVersion === sessionVersion) {
        error.value = toErrorMessage(err, 'Не удалось выполнить бросок');
      }
      return null;
    } finally {
      if (currentVersion === sessionVersion) {
        submitting.value = false;
      }
    }
  }

  async function clearHistory(token: string): Promise<boolean> {
    if (!token || clearing.value) {
      return false;
    }

    activeSessionToken = token;
    const currentVersion = sessionVersion;
    clearing.value = true;
    error.value = null;

    try {
      await rollsApi.clearRolls(token);
      if (currentVersion === sessionVersion && activeSessionToken === token) {
        rolls.value = [];
      }
      return true;
    } catch (err: unknown) {
      if (currentVersion === sessionVersion) {
        error.value = toErrorMessage(err, 'Не удалось очистить историю бросков');
      }
      return false;
    } finally {
      if (currentVersion === sessionVersion) {
        clearing.value = false;
      }
    }
  }

  function clearError(): void {
    error.value = null;
  }

  function reset(): void {
    sessionVersion += 1;
    activeSessionToken = null;
    rolls.value = [];
    drawerOpen.value = false;
    loading.value = false;
    submitting.value = false;
    clearing.value = false;
    loaded.value = false;
    unreadCount.value = 0;
    error.value = null;
  }

  return {
    rolls,
    drawerOpen,
    loading,
    submitting,
    clearing,
    loaded,
    unreadCount,
    error,
    loadRolls,
    openDrawer,
    closeDrawer,
    handleSseRollsUpdated,
    createRoll,
    clearHistory,
    clearError,
    reset,
  };
});
