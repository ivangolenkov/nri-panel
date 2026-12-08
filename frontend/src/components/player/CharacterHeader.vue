<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Character } from '../../types/api';
import {
  EFFECT_KIND_LABELS,
  effectBadgeClasses,
  effectDetailCardClasses,
  getCharacterInitials,
} from '../../utils/formatters';

const props = defineProps<{
  character: Character;
}>();

const expandedEffectIds = ref<Set<string>>(new Set());

const initials = computed(() => getCharacterInitials(props.character.name));

const expandedEffects = computed(() =>
  props.character.statusEffects.filter((effect) =>
    expandedEffectIds.value.has(effect.id),
  ),
);

function toggleEffect(effectId: string): void {
  const next = new Set(expandedEffectIds.value);
  if (next.has(effectId)) {
    next.delete(effectId);
  } else {
    next.add(effectId);
  }
  expandedEffectIds.value = next;
}
</script>

<template>
  <header
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center gap-4">
      <img
        v-if="character.avatarUrl"
        :src="character.avatarUrl"
        :alt="character.name"
        class="h-16 w-16 shrink-0 rounded-2xl border border-amber-500/30 object-cover shadow-md sm:h-20 sm:w-20"
      >
      <div
        v-else
        class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-slate-800 text-xl font-bold tracking-wide text-amber-300 shadow-md sm:h-20 sm:w-20 sm:text-2xl"
        aria-hidden="true"
      >
        {{ initials }}
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h1
            class="break-words text-xl font-bold tracking-tight text-slate-100 sm:text-2xl"
          >
            {{ character.name }}
          </h1>
          <span
            class="inline-flex shrink-0 items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
          >
            Уровень {{ character.level }}
          </span>
        </div>

        <p
          v-if="character.statusEffects.length === 0"
          class="mt-2 text-xs text-slate-500"
        >
          Активных статус-эффектов нет
        </p>
      </div>
    </div>

    <div
      v-if="character.statusEffects.length > 0"
      class="mt-4 border-t border-slate-800/80 pt-3"
    >
      <div class="flex flex-wrap gap-2">
        <button
          v-for="effect in character.statusEffects"
          :key="effect.id"
          type="button"
          :aria-expanded="expandedEffectIds.has(effect.id)"
          :data-effect-kind="effect.kind"
          :class="[
            'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition active:scale-[0.98]',
            effectBadgeClasses(effect.kind),
          ]"
          @click="toggleEffect(effect.id)"
        >
          <span>{{ effect.name }}</span>
          <span
            v-if="effect.duration"
            class="opacity-75"
          >
            ({{ effect.duration }})
          </span>
        </button>
      </div>

      <div
        v-if="expandedEffects.length > 0"
        class="mt-3 space-y-2"
      >
        <div
          v-for="effect in expandedEffects"
          :key="effect.id"
          :class="[
            'rounded-xl border p-3 text-sm',
            effectDetailCardClasses(effect.kind),
          ]"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-slate-100">{{ effect.name }}</span>
            <span class="text-xs text-slate-400">
              {{ EFFECT_KIND_LABELS[effect.kind] }}
              <template v-if="effect.duration">
                · Длительность: {{ effect.duration }}
              </template>
            </span>
          </div>
          <p class="mt-1.5 break-words text-xs leading-relaxed text-slate-300">
            {{ effect.description || 'Описание отсутствует' }}
          </p>
        </div>
      </div>
    </div>
  </header>
</template>
