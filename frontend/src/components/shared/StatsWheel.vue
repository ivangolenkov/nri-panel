<script setup lang="ts">
import { computed, useId } from 'vue';
import type { StatName } from '../../types/api';
import { STAT_LABELS } from '../../utils/formatters';

const props = withDefaults(
  defineProps<{
    strength: number;
    magic: number;
    agility: number;
    canSpend?: boolean;
    spending?: boolean;
    compact?: boolean;
  }>(),
  {
    canSpend: false,
    spending: false,
    compact: false,
  },
);

const emit = defineEmits<{
  selectStat: [stat: StatName];
}>();

const uid = useId();

const gradientIds = computed(() => ({
  strength: `stats-wheel-red-${uid}`,
  magic: `stats-wheel-blue-${uid}`,
  agility: `stats-wheel-green-${uid}`,
}));

interface SectorItem {
  key: StatName;
  label: string;
  value: number;
  color: 'red' | 'blue' | 'green';
  path: string;
  positionStyle: { left: string; top: string };
}

const sectors = computed<SectorItem[]>(() => [
  {
    key: 'strength',
    label: STAT_LABELS.strength,
    value: props.strength,
    color: 'red',
    path: 'M 150 150 L 28.76 80 A 140 140 0 0 1 271.24 80 Z',
    positionStyle: { left: '50%', top: '24.5%' },
  },
  {
    key: 'magic',
    label: STAT_LABELS.magic,
    value: props.magic,
    color: 'blue',
    path: 'M 150 150 L 271.24 80 A 140 140 0 0 1 150 290 Z',
    positionStyle: { left: '72%', top: '63.5%' },
  },
  {
    key: 'agility',
    label: STAT_LABELS.agility,
    value: props.agility,
    color: 'green',
    path: 'M 150 150 L 150 290 A 140 140 0 0 1 28.76 80 Z',
    positionStyle: { left: '28%', top: '63.5%' },
  },
]);
</script>

<template>
  <div
    data-testid="stats-wheel"
    :class="[
      'relative mx-auto aspect-square select-none',
      compact ? 'w-52 sm:w-56' : 'w-72 sm:w-80',
    ]"
  >
    <svg
      viewBox="0 0 300 300"
      class="h-full w-full drop-shadow-[0_10px_24px_rgba(2,6,23,0.65)]"
      role="img"
      aria-label="Круг характеристик: Сила, Магия и Ловкость"
    >
      <defs>
        <radialGradient
          :id="gradientIds.strength"
          cx="50%"
          cy="25%"
          r="70%"
        >
          <stop
            offset="0%"
            stop-color="#ef4444"
          />
          <stop
            offset="100%"
            stop-color="#991b1b"
          />
        </radialGradient>

        <radialGradient
          :id="gradientIds.magic"
          cx="75%"
          cy="68%"
          r="70%"
        >
          <stop
            offset="0%"
            stop-color="#3b82f6"
          />
          <stop
            offset="100%"
            stop-color="#1e3a8a"
          />
        </radialGradient>

        <radialGradient
          :id="gradientIds.agility"
          cx="25%"
          cy="68%"
          r="70%"
        >
          <stop
            offset="0%"
            stop-color="#22c55e"
          />
          <stop
            offset="100%"
            stop-color="#166534"
          />
        </radialGradient>
      </defs>

      <path
        v-for="sector in sectors"
        :key="sector.key"
        :d="sector.path"
        :fill="`url(#${gradientIds[sector.key]})`"
        stroke="#0f172a"
        stroke-width="4"
        stroke-linejoin="round"
        :data-stat-sector="sector.key"
        :data-sector-color="sector.color"
      />

      <circle
        cx="150"
        cy="150"
        r="140"
        fill="none"
        stroke="rgba(248, 250, 252, 0.22)"
        stroke-width="2"
      />

      <circle
        cx="150"
        cy="150"
        r="16"
        fill="#0f172a"
        stroke="rgba(251, 191, 36, 0.55)"
        stroke-width="2"
      />
      <circle
        cx="150"
        cy="150"
        r="4"
        fill="#fbbf24"
      />
    </svg>

    <div
      v-for="sector in sectors"
      :key="`label-${sector.key}`"
      :data-stat-overlay="sector.key"
      :style="sector.positionStyle"
      class="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center text-center"
    >
      <span
        :class="[
          'font-semibold uppercase tracking-wide text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]',
          compact ? 'text-[10px]' : 'text-xs sm:text-sm',
        ]"
      >
        {{ sector.label }}
      </span>

      <span
        :class="[
          'mt-0.5 font-extrabold tabular-nums leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]',
          compact ? 'text-xl' : 'text-2xl sm:text-3xl',
          sector.value < 0
            ? 'rounded-lg bg-slate-950/55 px-2 py-0.5 text-rose-200 ring-1 ring-rose-300/40'
            : sector.value === 0
              ? 'text-white/85'
              : 'text-white',
        ]"
      >
        {{ sector.value }}
      </span>

      <button
        v-if="canSpend"
        type="button"
        :disabled="spending"
        :aria-label="`Повысить ${sector.label}`"
        class="pointer-events-auto mt-1.5 inline-flex h-7 min-w-9 items-center justify-center rounded-full border border-amber-300/80 bg-slate-950/80 px-2.5 text-sm font-bold text-amber-300 shadow-md transition hover:bg-amber-400 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
        @click="emit('selectStat', sector.key)"
      >
        +
      </button>
    </div>
  </div>
</template>
