<script setup lang="ts">
import { computed } from 'vue';
import type { PlayerQuest, QuestStatus } from '../../types/api';
import {
  QUEST_STATUS_LABELS,
  QUEST_STEP_STATUS_LABELS,
} from '../../utils/formatters';

const props = defineProps<{
  quest: PlayerQuest;
}>();

const sortedSteps = computed(() =>
  [...props.quest.steps].sort((a, b) => a.sortOrder - b.sortOrder),
);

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

function stepBadgeClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-amber-500/35 bg-amber-500/10 text-amber-300';
    case 'COMPLETED':
      return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300';
    case 'FAILED':
      return 'border-rose-500/35 bg-rose-500/10 text-rose-300';
  }
}

function stepMarkerClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-amber-400/70 bg-slate-900 text-amber-300';
    case 'COMPLETED':
      return 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300';
    case 'FAILED':
      return 'border-rose-500/60 bg-rose-500/20 text-rose-300';
  }
}

function stepTitleClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'text-slate-100';
    case 'COMPLETED':
      return 'text-slate-400 line-through';
    case 'FAILED':
      return 'text-rose-200/85';
  }
}
</script>

<template>
  <article
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex flex-wrap items-start justify-between gap-2">
      <h3 class="break-words text-base font-bold text-slate-100 sm:text-lg">
        {{ quest.title }}
      </h3>
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          v-if="quest.isGlobal"
          class="inline-flex shrink-0 items-center rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300"
        >
          Общий
        </span>
        <span
          :class="[
            'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
            questStatusBadgeClasses(quest.status),
          ]"
        >
          {{ QUEST_STATUS_LABELS[quest.status] }}
        </span>
      </div>
    </div>

    <p
      v-if="quest.description.trim().length > 0"
      class="mt-2.5 break-words whitespace-pre-wrap text-sm leading-relaxed text-slate-300"
    >
      {{ quest.description }}
    </p>

    <ul
      v-if="sortedSteps.length > 0"
      class="mt-4 space-y-2 border-t border-slate-800/80 pt-3.5"
    >
      <li
        v-for="step in sortedSteps"
        :key="step.id"
        :data-step-status="step.status"
        class="flex items-start justify-between gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2.5"
      >
        <div class="flex min-w-0 flex-1 items-start gap-2.5">
          <span
            :class="[
              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
              stepMarkerClasses(step.status),
            ]"
            aria-hidden="true"
          >
            <svg
              v-if="step.status === 'COMPLETED'"
              class="h-3.5 w-3.5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.25 7.3a1 1 0 0 1-1.42-.004L3.29 9.21a1 1 0 1 1 1.42-1.408l4.04 4.07 6.54-6.588a1 1 0 0 1 1.414.006Z"
                clip-rule="evenodd"
              />
            </svg>
            <svg
              v-else-if="step.status === 'FAILED'"
              class="h-3.5 w-3.5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M4.293 4.293a1 1 0 0 1 1.414 0L10 8.586l4.293-4.293a1 1 0 1 1 1.414 1.414L11.414 10l4.293 4.293a1 1 0 0 1-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 0 1-1.414-1.414L8.586 10 4.293 5.707a1 1 0 0 1 0-1.414Z"
                clip-rule="evenodd"
              />
            </svg>
            <span
              v-else
              class="h-1.5 w-1.5 rounded-full bg-amber-400"
            />
          </span>

          <span
            :class="[
              'break-words text-sm leading-snug',
              stepTitleClasses(step.status),
            ]"
          >
            {{ step.title }}
          </span>
        </div>

        <span
          :class="[
            'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
            stepBadgeClasses(step.status),
          ]"
        >
          {{ QUEST_STEP_STATUS_LABELS[step.status] }}
        </span>
      </li>
    </ul>
  </article>
</template>
