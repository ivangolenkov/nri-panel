<script setup lang="ts">
import { computed } from 'vue';
import type { Character, StatName } from '../../types/api';
import { STAT_LABELS } from '../../utils/formatters';

const props = defineProps<{
  character: Character;
  spending: boolean;
}>();

const emit = defineEmits<{
  selectStat: [stat: StatName];
}>();

interface StatCard {
  key: StatName;
  label: string;
  value: number;
}

const statCards = computed<StatCard[]>(() => [
  { key: 'strength', label: STAT_LABELS.strength, value: props.character.strength },
  { key: 'agility', label: STAT_LABELS.agility, value: props.character.agility },
  { key: 'magic', label: STAT_LABELS.magic, value: props.character.magic },
]);

function valueColorClass(value: number): string {
  if (value < 0) {
    return 'text-rose-400';
  }
  if (value === 0) {
    return 'text-slate-300';
  }
  return 'text-slate-100';
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Характеристики
      </h2>
    </div>

    <div
      v-if="character.unspentStatPoints > 0"
      class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-200"
      role="status"
    >
      <span class="font-medium">
        Доступно очков характеристик:
        <strong class="font-bold text-amber-300">{{
          character.unspentStatPoints
        }}</strong>
      </span>
      <span class="text-xs text-amber-300/80">
        Нажмите +, чтобы распределить
      </span>
    </div>

    <div class="mt-3 grid grid-cols-3 gap-2.5 sm:gap-4">
      <div
        v-for="stat in statCards"
        :key="stat.key"
        class="flex flex-col items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-3 text-center sm:p-4"
      >
        <span class="text-xs font-medium text-slate-400 sm:text-sm">{{
          stat.label
        }}</span>

        <span
          :class="[
            'mt-1.5 text-2xl font-bold tabular-nums sm:text-3xl',
            valueColorClass(stat.value),
          ]"
        >
          {{ stat.value }}
        </span>

        <button
          v-if="character.unspentStatPoints > 0"
          type="button"
          :disabled="spending"
          :aria-label="`Повысить ${stat.label}`"
          class="mt-2.5 inline-flex min-h-9 min-w-11 items-center justify-center rounded-lg border border-amber-500/50 bg-amber-500/20 px-3 py-1 text-base font-bold text-amber-300 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('selectStat', stat.key)"
        >
          +
        </button>
      </div>
    </div>
  </section>
</template>
