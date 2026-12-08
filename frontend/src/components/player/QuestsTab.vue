<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PlayerQuest, QuestStatus } from '../../types/api';
import QuestCard from './QuestCard.vue';

const props = defineProps<{
  quests: PlayerQuest[];
  loading?: boolean;
}>();

const selectedStatus = ref<QuestStatus>('ACTIVE');

const statusFilters: Array<{
  status: QuestStatus;
  label: string;
  emptyText: string;
}> = [
  { status: 'ACTIVE', label: 'Активные', emptyText: 'Нет активных квестов' },
  {
    status: 'COMPLETED',
    label: 'Выполненные',
    emptyText: 'Нет выполненных квестов',
  },
  {
    status: 'FAILED',
    label: 'Проваленные',
    emptyText: 'Нет проваленных квестов',
  },
];

const counts = computed<Record<QuestStatus, number>>(() => {
  const result: Record<QuestStatus, number> = {
    ACTIVE: 0,
    COMPLETED: 0,
    FAILED: 0,
  };
  for (const quest of props.quests) {
    result[quest.status] += 1;
  }
  return result;
});

const filteredQuests = computed(() =>
  props.quests.filter((quest) => quest.status === selectedStatus.value),
);

const emptyStateText = computed(
  () =>
    statusFilters.find((item) => item.status === selectedStatus.value)
      ?.emptyText ?? 'Квестов нет',
);
</script>

<template>
  <section class="space-y-4">
    <div
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
    >
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Квесты
      </h2>

      <div
        class="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1"
        role="group"
        aria-label="Фильтр статуса квестов"
      >
        <button
          v-for="filter in statusFilters"
          :key="filter.status"
          type="button"
          :aria-pressed="selectedStatus === filter.status"
          :class="[
            'flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:text-sm',
            selectedStatus === filter.status
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
          ]"
          @click="selectedStatus = filter.status"
        >
          <span class="truncate">{{ filter.label }}</span>
          <span
            :class="[
              'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
              selectedStatus === filter.status
                ? 'bg-slate-950/20 text-slate-950'
                : 'bg-slate-800 text-slate-300',
            ]"
          >
            {{ counts[filter.status] }}
          </span>
        </button>
      </div>
    </div>

    <div
      v-if="loading && quests.length === 0"
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center text-sm text-slate-400 shadow-lg"
      role="status"
    >
      Загрузка журнала квестов...
    </div>

    <div
      v-else-if="filteredQuests.length === 0"
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center text-sm text-slate-400 shadow-lg"
    >
      {{ emptyStateText }}
    </div>

    <ul
      v-else
      class="space-y-4"
    >
      <li
        v-for="quest in filteredQuests"
        :key="quest.id"
      >
        <QuestCard :quest="quest" />
      </li>
    </ul>
  </section>
</template>
