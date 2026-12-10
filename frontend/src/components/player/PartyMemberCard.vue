<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PartyMember } from '../../types/api';
import {
  EFFECT_KIND_LABELS,
  effectBadgeClasses,
  effectDetailCardClasses,
  formatRelationValue,
  formatVisibilityLabel,
  getCharacterInitials,
  RELATION_KIND_LABELS,
  relationKindBadgeClasses,
  relationValueBadgeClasses,
  visibilityBadgeClasses,
} from '../../utils/formatters';

const props = defineProps<{
  member: PartyMember;
}>();

const expandedEffectIds = ref<Set<string>>(new Set());

const initials = computed(() => getCharacterInitials(props.member.name));

const expandedEffects = computed(() =>
  props.member.statusEffects.filter((effect) =>
    expandedEffectIds.value.has(effect.id),
  ),
);

const memberRelations = computed(() => props.member.relations ?? []);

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
  <article
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center gap-3.5 sm:gap-4">
      <img
        v-if="member.avatarUrl"
        :src="member.avatarUrl"
        :alt="member.name"
        class="h-14 w-14 shrink-0 rounded-2xl border border-amber-500/30 object-cover shadow-md sm:h-16 sm:w-16"
      >
      <div
        v-else
        class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-slate-800 text-lg font-bold tracking-wide text-amber-300 shadow-md sm:h-16 sm:w-16 sm:text-xl"
        aria-hidden="true"
      >
        {{ initials }}
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="break-words text-lg font-bold text-slate-100">
            {{ member.name }}
          </h3>
          <span
            class="inline-flex shrink-0 items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
          >
            Уровень {{ member.level }}
          </span>
        </div>

        <p
          v-if="member.statusEffects.length === 0"
          class="mt-1.5 text-xs text-slate-500"
        >
          Активных статус-эффектов нет
        </p>
      </div>
    </div>

    <div
      v-if="member.statusEffects.length > 0"
      class="mt-3.5 border-t border-slate-800/80 pt-3"
    >
      <div class="flex flex-wrap gap-2">
        <button
          v-for="effect in member.statusEffects"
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

    <div class="mt-3.5 border-t border-slate-800/80 pt-3">
      <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
        Заметки
      </h4>

      <p
        v-if="member.notes.length === 0"
        class="mt-2 text-xs text-slate-500"
      >
        Доступных заметок нет
      </p>

      <ul
        v-else
        class="mt-2 space-y-2"
      >
        <li
          v-for="note in member.notes"
          :key="note.id"
          class="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <h5 class="break-words text-sm font-semibold text-slate-100">
              {{ note.title }}
            </h5>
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
            class="mt-1.5 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
          >
            {{ note.content }}
          </p>
        </li>
      </ul>
    </div>

    <div class="mt-3.5 border-t border-slate-800/80 pt-3">
      <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
        Отношения
      </h4>

      <p
        v-if="memberRelations.length === 0"
        class="mt-2 text-xs text-slate-500"
      >
        Личных отношений пока нет
      </p>

      <ul
        v-else
        class="mt-2 space-y-2"
      >
        <li
          v-for="relation in memberRelations"
          :key="relation.id"
          class="rounded-xl border border-slate-800 bg-slate-950/60 p-3"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <h5 class="break-words text-sm font-semibold text-slate-100">
                  {{ relation.name }}
                </h5>
                <span
                  :class="[
                    'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                    relationKindBadgeClasses(relation.kind),
                  ]"
                >
                  {{ RELATION_KIND_LABELS[relation.kind] }}
                </span>
              </div>
              <p
                v-if="relation.comment.trim().length > 0"
                class="mt-1.5 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
              >
                {{ relation.comment }}
              </p>
            </div>
            <span
              :data-relation-value="relation.value"
              :class="[
                'inline-flex shrink-0 min-w-10 items-center justify-center rounded-lg border px-2 py-0.5 text-xs font-bold tabular-nums',
                relationValueBadgeClasses(relation.value),
              ]"
            >
              {{ formatRelationValue(relation.value) }}
            </span>
          </div>
        </li>
      </ul>
    </div>
  </article>
</template>
