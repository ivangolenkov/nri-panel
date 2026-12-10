<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import GmCharactersTab from '../components/gm/GmCharactersTab.vue';
import GmQuestsTab from '../components/gm/GmQuestsTab.vue';
import GmRelationsTab from '../components/gm/GmRelationsTab.vue';
import GmSessionRestoreModal from '../components/gm/GmSessionRestoreModal.vue';
import DiceRollerDrawer from '../components/shared/DiceRollerDrawer.vue';
import { useGmStore } from '../stores/gm';
import type { RestoreSessionResult } from '../types/api';
import AccessDeniedView from './AccessDeniedView.vue';

type GmTab = 'characters' | 'quests' | 'relations';

const route = useRoute();
const gmStore = useGmStore();

const activeTab = ref<GmTab>('characters');
const restoreModalOpen = ref(false);
const sessionNotice = ref<string | null>(null);

const routeToken = computed(() => {
  const raw = route.params.token;
  return typeof raw === 'string' ? raw : '';
});

const tabs: Array<{ id: GmTab; label: string }> = [
  { id: 'characters', label: 'Персонажи' },
  { id: 'quests', label: 'Квесты' },
  { id: 'relations', label: 'Отношения' },
];

watch(
  routeToken,
  (nextToken) => {
    activeTab.value = 'characters';
    restoreModalOpen.value = false;
    sessionNotice.value = null;
    void gmStore.initSession(nextToken);
  },
  { immediate: true },
);

onUnmounted(() => {
  gmStore.disconnectEvents();
});

function retryLoad(): void {
  void gmStore.initSession(routeToken.value);
}

function buildExportFilename(isoDate: string): string {
  const date = new Date(isoDate);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = [
    safeDate.getFullYear(),
    pad(safeDate.getMonth() + 1),
    pad(safeDate.getDate()),
  ].join('-');
  const time = `${pad(safeDate.getHours())}-${pad(safeDate.getMinutes())}`;
  return `nri-session-${stamp}_${time}.json`;
}

async function handleExportSession(): Promise<void> {
  sessionNotice.value = null;
  const snapshot = await gmStore.exportSession();
  if (!snapshot) {
    return;
  }

  const filename = buildExportFilename(
    snapshot.exportedAt ?? new Date().toISOString(),
  );
  const jsonText = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  sessionNotice.value = `Сессия экспортирована в файл ${filename}`;
}

function handleSessionRestored(result: RestoreSessionResult): void {
  const relationsSuffix =
    typeof result.counts.relations === 'number'
      ? `, отношений — ${result.counts.relations}`
      : '';
  sessionNotice.value = `Сессия восстановлена: персонажей — ${result.counts.characters}, квестов — ${result.counts.quests}, бросков — ${result.counts.diceRolls}${relationsSuffix}.`;
}
</script>

<template>
  <AccessDeniedView v-if="gmStore.accessDenied" />

  <div
    v-else
    class="mx-auto min-h-screen w-full max-w-7xl px-4 pt-4 pb-12 sm:px-6 sm:pt-6"
  >
    <header
      class="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/95 px-4 py-3.5 shadow-lg sm:px-5"
    >
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300"
          >
            Панель гейммастера
          </span>
          <span
            :class="[
              'inline-flex items-center gap-1.5 text-[11px] font-medium',
              gmStore.sseConnected ? 'text-emerald-400' : 'text-slate-500',
            ]"
          >
            <span
              :class="[
                'h-1.5 w-1.5 rounded-full',
                gmStore.sseConnected ? 'bg-emerald-400' : 'bg-slate-600',
              ]"
            />
            {{ gmStore.sseConnected ? 'Live' : 'Офлайн' }}
          </span>
        </div>

        <h1 class="mt-1 text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
          Мастерский дашборд
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <div
          v-if="gmStore.initialized"
          class="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            class="min-h-10 rounded-xl border border-slate-700 bg-slate-800/90 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:bg-slate-800 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="gmStore.exportingSession || gmStore.importingSession"
            @click="handleExportSession"
          >
            {{ gmStore.exportingSession ? 'Экспорт...' : 'Экспорт JSON' }}
          </button>
          <button
            type="button"
            class="min-h-10 rounded-xl border border-slate-700 bg-slate-800/90 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:bg-slate-800 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="gmStore.exportingSession || gmStore.importingSession"
            @click="restoreModalOpen = true"
          >
            Восстановить
          </button>
        </div>

        <nav
          class="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/90 p-1"
          role="tablist"
          aria-label="Разделы панели мастера"
        >
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :class="[
              'min-h-10 rounded-lg px-4 py-1.5 text-sm font-semibold transition',
              activeTab === tab.id
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
            ]"
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </nav>
      </div>
    </header>

    <div
      v-if="gmStore.loading && !gmStore.initialized"
      class="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center"
      role="status"
    >
      <div
        class="h-9 w-9 animate-spin rounded-full border-2 border-amber-400 border-t-transparent"
      />
      <p class="text-sm text-slate-400">
        Загрузка панели мастера...
      </p>
    </div>

    <div
      v-else-if="gmStore.error && !gmStore.initialized"
      class="mx-auto mt-10 max-w-md rounded-2xl border border-rose-500/30 bg-slate-900/90 p-5 text-center"
    >
      <p class="text-sm text-rose-300">
        {{ gmStore.error }}
      </p>
      <button
        type="button"
        class="mt-4 min-h-11 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
        @click="retryLoad"
      >
        Повторить
      </button>
    </div>

    <template v-else>
      <div
        v-if="sessionNotice"
        class="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3.5 py-2.5 text-xs text-emerald-200"
        role="status"
      >
        <span>{{ sessionNotice }}</span>
        <button
          type="button"
          class="shrink-0 font-semibold text-emerald-300 underline"
          @click="sessionNotice = null"
        >
          Скрыть
        </button>
      </div>

      <div
        v-if="gmStore.error"
        class="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
        role="alert"
      >
        <span>{{ gmStore.error }}</span>
        <button
          type="button"
          class="shrink-0 font-semibold text-rose-300 underline"
          @click="gmStore.clearError"
        >
          Скрыть
        </button>
      </div>

      <GmCharactersTab v-if="activeTab === 'characters'" />

      <GmQuestsTab v-else-if="activeTab === 'quests'" />

      <GmRelationsTab v-else />

      <GmSessionRestoreModal
        :open="restoreModalOpen"
        @close="restoreModalOpen = false"
        @restored="handleSessionRestored"
      />

      <DiceRollerDrawer
        :token="routeToken"
        role="GM"
      />
    </template>
  </div>
</template>
