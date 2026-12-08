<script setup lang="ts">
import type { InventoryItem } from '../../types/api';

defineProps<{
  items: InventoryItem[];
}>();
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
      Инвентарь
    </h2>

    <p
      v-if="items.length === 0"
      class="mt-3 text-sm text-slate-500"
    >
      Инвентарь пуст
    </p>

    <ul
      v-else
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <div class="flex items-start justify-between gap-2">
          <h3 class="break-words text-sm font-semibold text-slate-100">
            {{ item.name }}
          </h3>
          <span
            class="inline-flex shrink-0 items-center rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-300"
          >
            ×{{ item.quantity }}
          </span>
        </div>
        <p
          v-if="item.description.trim().length > 0"
          class="mt-1 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
        >
          {{ item.description }}
        </p>
      </li>
    </ul>
  </section>
</template>
