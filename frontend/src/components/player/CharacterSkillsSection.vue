<script setup lang="ts">
import { ref } from 'vue';
import type { Skill } from '../../types/api';
import { formatPlayerSkillLabel } from '../../utils/formatters';

defineProps<{
  skills: Skill[];
}>();

const expandedSkillIds = ref<Set<string>>(new Set());

function toggleSkill(skillId: string): void {
  const next = new Set(expandedSkillIds.value);
  if (next.has(skillId)) {
    next.delete(skillId);
  } else {
    next.add(skillId);
  }
  expandedSkillIds.value = next;
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
      Навыки
    </h2>

    <p
      v-if="skills.length === 0"
      class="mt-3 text-sm text-slate-500"
    >
      Навыки пока не добавлены
    </p>

    <ul
      v-else
      class="mt-3 space-y-2"
    >
      <li
        v-for="skill in skills"
        :key="skill.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60"
      >
        <button
          v-if="skill.description.trim().length > 0"
          type="button"
          :aria-expanded="expandedSkillIds.has(skill.id)"
          class="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-800/50"
          @click="toggleSkill(skill.id)"
        >
          <span class="break-words text-sm font-medium text-slate-100">{{
            formatPlayerSkillLabel(skill.name, skill.level)
          }}</span>
          <span class="shrink-0 text-xs text-slate-400">
            {{ expandedSkillIds.has(skill.id) ? 'Скрыть' : 'Подробнее' }}
          </span>
        </button>

        <div
          v-else
          class="flex min-h-11 items-center px-3.5 py-2.5"
        >
          <span class="break-words text-sm font-medium text-slate-100">{{
            formatPlayerSkillLabel(skill.name, skill.level)
          }}</span>
        </div>

        <p
          v-if="
            skill.description.trim().length > 0 &&
              expandedSkillIds.has(skill.id)
          "
          class="border-t border-slate-800/80 px-3.5 py-2.5 break-words text-xs leading-relaxed text-slate-300"
        >
          {{ skill.description }}
        </p>
      </li>
    </ul>
  </section>
</template>
