<script setup lang="ts">
import type { PlayerNote } from '../../types/api';
import { formatDateTime } from '../../utils/formatters';

defineProps<{
  notes: PlayerNote[];
}>();
</script>

<template>
  <section
    data-testid="gm-player-notebook-readonly"
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Блокнот игрока (только чтение)
      </h3>
      <span
        class="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-400"
      >
        Только просмотр
      </span>
    </div>

    <p
      v-if="notes.length === 0"
      class="mt-3 text-sm text-slate-500"
    >
      Игрок пока не добавил записей в свой блокнот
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
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h4 class="break-words text-sm font-semibold text-slate-100">
            {{ note.title }}
          </h4>
          <span class="text-[11px] text-slate-500">
            Обновлено: {{ formatDateTime(note.updatedAt) }}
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
