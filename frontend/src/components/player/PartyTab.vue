<script setup lang="ts">
import type { PartyMember } from '../../types/api';
import PartyMemberCard from './PartyMemberCard.vue';

defineProps<{
  party: PartyMember[];
  loading?: boolean;
}>();
</script>

<template>
  <section class="space-y-4">
    <div
      class="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3.5 shadow-lg sm:px-5"
    >
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Партия
      </h2>
      <span
        v-if="party.length > 0"
        class="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300 tabular-nums"
      >
        {{ party.length }}
      </span>
    </div>

    <div
      v-if="loading && party.length === 0"
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center text-sm text-slate-400 shadow-lg"
      role="status"
    >
      Загрузка состава партии...
    </div>

    <div
      v-else-if="party.length === 0"
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center text-sm text-slate-400 shadow-lg"
    >
      В партии пока нет других персонажей
    </div>

    <ul
      v-else
      class="space-y-4"
    >
      <li
        v-for="member in party"
        :key="member.id"
      >
        <PartyMemberCard :member="member" />
      </li>
    </ul>
  </section>
</template>
