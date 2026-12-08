<script setup lang="ts">
import type { Spell } from '../../types/api';

defineProps<{
  spells: Spell[];
}>();
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
      Известные заклинания
    </h2>

    <p
      v-if="spells.length === 0"
      class="mt-3 text-sm text-slate-500"
    >
      Заклинания пока не изучены
    </p>

    <ul
      v-else
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="spell in spells"
        :key="spell.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <h3 class="break-words text-sm font-semibold text-violet-300">
          {{ spell.name }}
        </h3>
        <p
          v-if="spell.description.trim().length > 0"
          class="mt-1 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
        >
          {{ spell.description }}
        </p>
      </li>
    </ul>
  </section>
</template>
