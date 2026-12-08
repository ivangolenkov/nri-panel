<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useGmStore } from '../../stores/gm';
import type { GmQuest, QuestStatus } from '../../types/api';
import { QUEST_STATUS_LABELS } from '../../utils/formatters';
import GmQuestEditor from './GmQuestEditor.vue';

type QuestFilter = 'ALL' | QuestStatus;

const gmStore = useGmStore();

const statusFilter = ref<QuestFilter>('ALL');
const isCreating = ref(false);
const newTitle = ref('');
const newDescription = ref('');
const newIsGlobal = ref(false);

const filterOptions: Array<{ id: QuestFilter; label: string }> = [
  { id: 'ALL', label: 'Все' },
  { id: 'ACTIVE', label: 'Активные' },
  { id: 'COMPLETED', label: 'Выполненные' },
  { id: 'FAILED', label: 'Проваленные' },
];

onMounted(() => {
  if (!gmStore.questsInitialized && !gmStore.questsLoading) {
    void gmStore.loadQuests();
  }
});

const counts = computed<Record<QuestFilter, number>>(() => {
  const result: Record<QuestFilter, number> = {
    ALL: gmStore.quests.length,
    ACTIVE: 0,
    COMPLETED: 0,
    FAILED: 0,
  };
  for (const quest of gmStore.quests) {
    result[quest.status] += 1;
  }
  return result;
});

const filteredQuests = computed<GmQuest[]>(() => {
  if (statusFilter.value === 'ALL') {
    return gmStore.quests;
  }
  return gmStore.quests.filter(
    (quest) => quest.status === statusFilter.value,
  );
});

const activeQuest = computed<GmQuest | null>(() => {
  if (filteredQuests.value.length === 0) {
    return null;
  }
  return (
    filteredQuests.value.find(
      (quest) => quest.id === gmStore.selectedQuest?.id,
    ) ??
    filteredQuests.value[0] ??
    null
  );
});

function questStatusBadgeClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    case 'COMPLETED':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
    case 'FAILED':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  }
}

function setStatusFilter(next: QuestFilter): void {
  statusFilter.value = next;
}

function toggleCreateForm(): void {
  isCreating.value = !isCreating.value;
  if (!isCreating.value) {
    newTitle.value = '';
    newDescription.value = '';
    newIsGlobal.value = false;
  }
}

async function submitCreateQuest(): Promise<void> {
  const title = newTitle.value.trim();
  if (!title || gmStore.mutating) {
    return;
  }

  const filterAtSubmit = statusFilter.value;
  const created = await gmStore.createQuest({
    title,
    description: newDescription.value,
    isGlobal: newIsGlobal.value,
  });

  if (created) {
    newTitle.value = '';
    newDescription.value = '';
    newIsGlobal.value = false;
    isCreating.value = false;
    if (
      statusFilter.value === filterAtSubmit &&
      statusFilter.value !== 'ALL' &&
      statusFilter.value !== created.status
    ) {
      statusFilter.value = 'ALL';
    }
  }
}
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
    <aside
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg"
      aria-label="Список квестов кампании"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Конструктор квестов
          </h2>
          <span
            class="inline-flex min-w-6 items-center justify-center rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300"
          >
            {{ gmStore.quests.length }}
          </span>
        </div>

        <button
          type="button"
          class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
          @click="toggleCreateForm"
        >
          {{ isCreating ? 'Закрыть' : '+ Новый квест' }}
        </button>
      </div>

      <div
        class="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-1"
        role="group"
        aria-label="Фильтр квестов по статусу"
      >
        <button
          v-for="filter in filterOptions"
          :key="filter.id"
          type="button"
          :aria-pressed="statusFilter === filter.id"
          :class="[
            'flex min-h-8 items-center justify-between gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition',
            statusFilter === filter.id
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
          ]"
          @click="setStatusFilter(filter.id)"
        >
          <span class="truncate">{{ filter.label }}</span>
          <span
            :class="[
              'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
              statusFilter === filter.id
                ? 'bg-slate-950/20 text-slate-950'
                : 'bg-slate-800 text-slate-300',
            ]"
          >
            {{ counts[filter.id] }}
          </span>
        </button>
      </div>

      <form
        v-if="isCreating"
        class="mt-3 space-y-2.5 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3"
        @submit.prevent="submitCreateQuest"
      >
        <div>
          <label
            for="sidebar-new-quest-title"
            class="block text-xs font-medium text-slate-300"
          >
            Название нового квеста
          </label>
          <input
            id="sidebar-new-quest-title"
            v-model="newTitle"
            type="text"
            required
            placeholder="Например: Тайна заброшенной башни"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="sidebar-new-quest-description"
            class="block text-xs font-medium text-slate-300"
          >
            Описание нового квеста
          </label>
          <textarea
            id="sidebar-new-quest-description"
            v-model="newDescription"
            rows="2"
            placeholder="Краткое введение..."
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        <label
          for="sidebar-new-quest-global"
          class="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300 select-none"
        >
          <input
            id="sidebar-new-quest-global"
            v-model="newIsGlobal"
            type="checkbox"
            class="h-4 w-4 rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-400"
          >
          <span>Сразу сделать общим (для всей партии)</span>
        </label>

        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            :disabled="gmStore.mutating"
            class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
            @click="toggleCreateForm"
          >
            Отмена
          </button>
          <button
            type="submit"
            :disabled="gmStore.mutating || newTitle.trim().length === 0"
            class="min-h-9 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Создать квест
          </button>
        </div>
      </form>

      <p
        v-if="gmStore.questsLoading && !gmStore.questsInitialized"
        class="mt-4 text-sm text-slate-400"
      >
        Загрузка квестов...
      </p>

      <p
        v-else-if="filteredQuests.length === 0"
        class="mt-4 text-sm text-slate-500"
      >
        {{
          gmStore.quests.length === 0
            ? 'Квестов пока нет'
            : 'Нет квестов с выбранным статусом'
        }}
      </p>

      <ul
        v-else
        class="mt-3 space-y-2"
      >
        <li
          v-for="quest in filteredQuests"
          :key="quest.id"
        >
          <button
            type="button"
            :aria-current="quest.id === activeQuest?.id ? 'true' : undefined"
            :class="[
              'w-full rounded-xl border px-3 py-2.5 text-left transition',
              quest.id === activeQuest?.id
                ? 'border-amber-500/60 bg-amber-500/10 text-slate-100 shadow-sm'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70',
            ]"
            @click="gmStore.selectQuest(quest.id)"
          >
            <div class="flex items-start justify-between gap-2">
              <p class="min-w-0 flex-1 truncate text-sm font-semibold">
                {{ quest.title }}
              </p>
              <span
                :class="[
                  'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                  questStatusBadgeClasses(quest.status),
                ]"
              >
                {{ QUEST_STATUS_LABELS[quest.status] }}
              </span>
            </div>

            <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>
                {{
                  quest.isGlobal
                    ? 'Вся партия'
                    : `Персонажей: ${quest.characterIds.length}`
                }}
              </span>
              <span>•</span>
              <span>Шагов: {{ quest.steps.length }}</span>
            </div>
          </button>
        </li>
      </ul>
    </aside>

    <div
      v-if="gmStore.questsLoading && !gmStore.questsInitialized"
      class="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center"
      role="status"
    >
      <div
        class="h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent"
      />
      <p class="text-sm text-slate-400">
        Загрузка списка квестов...
      </p>
    </div>

    <GmQuestEditor
      v-else-if="activeQuest"
      :key="activeQuest.id"
      :quest="activeQuest"
      :characters="gmStore.characters"
      :mutating="gmStore.mutating"
      :update-quest="gmStore.updateQuest"
      :delete-quest="gmStore.deleteQuest"
      :create-step="gmStore.createQuestStep"
      :update-step="gmStore.updateQuestStep"
      :delete-step="gmStore.deleteQuestStep"
      :reorder-steps="gmStore.reorderQuestSteps"
    />

    <section
      v-else-if="gmStore.quests.length === 0"
      class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/70 p-6 text-center sm:p-10"
    >
      <div class="w-full max-w-md">
        <h3 class="text-xl font-bold tracking-tight text-slate-100">
          Создать первый квест
        </h3>
        <p class="mt-2 text-sm leading-relaxed text-slate-400">
          Журнал квестов кампании пока пуст. Создайте первый квест, выберите получателей и добавьте ступенчатые шаги, которые можно открывать игрокам по мере прохождения.
        </p>

        <button
          v-if="!isCreating"
          type="button"
          class="mt-5 min-h-11 rounded-xl bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
          @click="isCreating = true"
        >
          Создать первый квест
        </button>
      </div>
    </section>

    <section
      v-else
      class="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center"
    >
      <p class="text-sm text-slate-400">
        В выбранном фильтре нет квестов.
      </p>
      <button
        type="button"
        class="mt-3 min-h-9 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
        @click="statusFilter = 'ALL'"
      >
        Показать все квесты
      </button>
    </section>
  </div>
</template>
