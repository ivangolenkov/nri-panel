<script setup lang="ts">
import type { CharacterNote } from '../../types/api';
import {
  formatVisibilityLabel,
  visibilityBadgeClasses,
} from '../../utils/formatters';

defineProps<{
  notes: CharacterNote[];
}>();
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
      Заметки мастера
    </h2>

    <p
      v-if="notes.length === 0"
      class="mt-3 text-sm text-slate-500"
    >
      Заметок от мастера пока нет
    </p>

    <ul
      v-else
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="note in notes"
        :key="note.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <div class="flex flex-wrap items-start justify-between gap-2">
          <h3 class="break-words text-sm font-semibold text-slate-100">
            {{ note.title }}
          </h3>
          <span
            :class="[
              'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
              visibilityBadgeClasses(note.visibility),
            ]"
          >
            {{ formatVisibilityLabel(note.visibility) }}
          </span>
        </div>
        <p
          v-if="note.content.trim().length > 0"
          class="mt-2 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
        >
          {{ note.content }}
        </p>
      </li>
    </ul>
  </section>
</template>
