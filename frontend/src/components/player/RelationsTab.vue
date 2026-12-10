<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { usePlayerStore } from '../../stores/player';
import type { Relation, RelationTargetKind } from '../../types/api';
import {
  formatRelationValue,
  parseIntegerInput,
  RELATION_KIND_LABELS,
  relationAttitudeLabel,
  relationKindBadgeClasses,
  relationValueBadgeClasses,
} from '../../utils/formatters';

type KindFilter = 'ALL' | RelationTargetKind;

const playerStore = usePlayerStore();

const selectedKind = ref<KindFilter>('ALL');

const showCreateForm = ref(false);
const createKind = ref<RelationTargetKind>('NPC');
const createName = ref('');
const createValue = ref<string | number>('0');
const createComment = ref('');
const createError = ref<string | null>(null);

const editingId = ref<string | null>(null);
const editKind = ref<RelationTargetKind>('NPC');
const editName = ref('');
const editValue = ref<string | number>('0');
const editComment = ref('');
const editError = ref<string | null>(null);

const confirmDeleteId = ref<string | null>(null);

onMounted(() => {
  void playerStore.loadRelations({
    silent: playerStore.relationsInitialized,
  });
});

const kindFilters: Array<{ id: KindFilter; label: string }> = [
  { id: 'ALL', label: 'Все' },
  { id: 'NPC', label: 'Персонажи' },
  { id: 'FACTION', label: 'Фракции' },
];

const kindCounts = computed<Record<KindFilter, number>>(() => {
  let npc = 0;
  let faction = 0;
  for (const rel of playerStore.relations) {
    if (rel.kind === 'NPC') {
      npc += 1;
    } else {
      faction += 1;
    }
  }
  return {
    ALL: playerStore.relations.length,
    NPC: npc,
    FACTION: faction,
  };
});

const filteredRelations = computed(() => {
  if (selectedKind.value === 'ALL') {
    return playerStore.relations;
  }
  return playerStore.relations.filter((rel) => rel.kind === selectedKind.value);
});

const globalRelations = computed(() =>
  filteredRelations.value.filter((rel) => rel.isGlobal),
);

const personalRelations = computed(() =>
  filteredRelations.value.filter((rel) => !rel.isGlobal),
);

function openCreateForm(): void {
  createError.value = null;
  showCreateForm.value = true;
}

function cancelCreateForm(): void {
  showCreateForm.value = false;
  createKind.value = 'NPC';
  createName.value = '';
  createValue.value = '0';
  createComment.value = '';
  createError.value = null;
}

async function submitCreate(): Promise<void> {
  const trimmedName = createName.value.trim();
  if (trimmedName.length === 0) {
    createError.value = 'Введите название персонажа или фракции';
    return;
  }

  const parsedValue = parseIntegerInput(createValue.value);
  if (parsedValue === null) {
    createError.value = 'Значение отношений должно быть целым числом';
    return;
  }

  createError.value = null;
  const created = await playerStore.createRelation({
    kind: createKind.value,
    name: trimmedName,
    value: parsedValue,
    comment: createComment.value.trim(),
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(relation: Relation): void {
  confirmDeleteId.value = null;
  editingId.value = relation.id;
  editKind.value = relation.kind;
  editName.value = relation.name;
  editValue.value = String(relation.value);
  editComment.value = relation.comment;
  editError.value = null;
}

function cancelEdit(): void {
  editingId.value = null;
  editError.value = null;
}

async function submitEdit(relationId: string): Promise<void> {
  const trimmedName = editName.value.trim();
  if (trimmedName.length === 0) {
    editError.value = 'Введите название персонажа или фракции';
    return;
  }

  const parsedValue = parseIntegerInput(editValue.value);
  if (parsedValue === null) {
    editError.value = 'Значение отношений должно быть целым числом';
    return;
  }

  editError.value = null;
  const updated = await playerStore.updateRelation(relationId, {
    kind: editKind.value,
    name: trimmedName,
    value: parsedValue,
    comment: editComment.value.trim(),
  });

  if (updated) {
    cancelEdit();
  }
}

async function adjustValue(relation: Relation, delta: number): Promise<void> {
  await playerStore.updateRelation(relation.id, {
    value: relation.value + delta,
  });
}

async function confirmDelete(relationId: string): Promise<void> {
  const ok = await playerStore.deleteRelation(relationId);
  if (ok) {
    confirmDeleteId.value = null;
    if (editingId.value === relationId) {
      editingId.value = null;
    }
  }
}
</script>

<template>
  <section class="space-y-4">
    <div
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            class="text-sm font-semibold uppercase tracking-wider text-slate-400"
          >
            Отношения в мире
          </h2>
          <p class="mt-1 text-xs text-slate-500">
            Положительные значения — дружелюбие, отрицательные — враждебность.
          </p>
        </div>

        <button
          v-if="!showCreateForm"
          type="button"
          class="min-h-10 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          @click="openCreateForm"
        >
          + Добавить отношение
        </button>
      </div>

      <div
        class="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1"
        role="group"
        aria-label="Фильтр типа отношений"
      >
        <button
          v-for="filter in kindFilters"
          :key="filter.id"
          type="button"
          :aria-pressed="selectedKind === filter.id"
          :class="[
            'flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:text-sm',
            selectedKind === filter.id
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
          ]"
          @click="selectedKind = filter.id"
        >
          <span class="truncate">{{ filter.label }}</span>
          <span
            :class="[
              'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
              selectedKind === filter.id
                ? 'bg-slate-950/20 text-slate-950'
                : 'bg-slate-800 text-slate-300',
            ]"
          >
            {{ kindCounts[filter.id] }}
          </span>
        </button>
      </div>

      <form
        v-if="showCreateForm"
        class="mt-4 space-y-3 rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5"
        @submit.prevent="submitCreate"
      >
        <h3 class="text-xs font-semibold uppercase tracking-wider text-amber-300">
          Новое личное отношение
        </h3>

        <div class="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              for="player-relation-kind"
              class="block text-xs font-medium text-slate-400"
            >
              Тип
            </label>
            <select
              id="player-relation-kind"
              v-model="createKind"
              class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            >
              <option value="NPC">
                Персонаж
              </option>
              <option value="FACTION">
                Фракция
              </option>
            </select>
          </div>

          <div>
            <label
              for="player-relation-name"
              class="block text-xs font-medium text-slate-400"
            >
              Название
            </label>
            <input
              id="player-relation-name"
              v-model="createName"
              type="text"
              placeholder="Например, Гильдия воров"
              class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="player-relation-value"
              class="block text-xs font-medium text-slate-400"
            >
              Значение
            </label>
            <input
              id="player-relation-value"
              v-model="createValue"
              type="number"
              step="1"
              class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            >
          </div>
        </div>

        <div>
          <label
            for="player-relation-comment"
            class="block text-xs font-medium text-slate-400"
          >
            Комментарий
          </label>
          <textarea
            id="player-relation-comment"
            v-model="createComment"
            rows="2"
            placeholder="История отношений, долги, услуги..."
            class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <p
          v-if="createError"
          class="text-xs text-rose-300"
          role="alert"
        >
          {{ createError }}
        </p>

        <div class="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            class="min-h-10 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-700"
            :disabled="playerStore.mutating"
            @click="cancelCreateForm"
          >
            Отмена
          </button>
          <button
            type="submit"
            class="min-h-10 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            :disabled="playerStore.mutating"
          >
            Сохранить
          </button>
        </div>
      </form>
    </div>

    <div
      v-if="playerStore.relationsLoading && !playerStore.relationsInitialized"
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center text-sm text-slate-400 shadow-lg"
      role="status"
    >
      Загрузка отношений...
    </div>

    <template v-else>
      <div
        class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3
            class="text-xs font-semibold uppercase tracking-wider text-amber-300"
          >
            Отношения партии (назначены ГМ)
          </h3>
          <span class="text-[11px] text-slate-500">
            Только чтение
          </span>
        </div>

        <p
          v-if="globalRelations.length === 0"
          class="mt-3 text-xs text-slate-500"
        >
          Общих отношений партии пока нет
        </p>

        <ul
          v-else
          class="mt-3 space-y-2.5"
        >
          <li
            v-for="relation in globalRelations"
            :key="relation.id"
            class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
          >
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="break-words text-sm font-semibold text-slate-100">
                    {{ relation.name }}
                  </h4>
                  <span
                    :class="[
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      relationKindBadgeClasses(relation.kind),
                    ]"
                  >
                    {{ RELATION_KIND_LABELS[relation.kind] }}
                  </span>
                  <span
                    class="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300"
                  >
                    Вся партия
                  </span>
                </div>
                <p
                  v-if="relation.comment.trim().length > 0"
                  class="mt-1.5 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
                >
                  {{ relation.comment }}
                </p>
              </div>

              <div class="flex shrink-0 flex-col items-end gap-0.5">
                <span
                  :data-relation-value="relation.value"
                  :class="[
                    'inline-flex min-w-12 items-center justify-center rounded-xl border px-2.5 py-1 text-sm font-bold tabular-nums',
                    relationValueBadgeClasses(relation.value),
                  ]"
                >
                  {{ formatRelationValue(relation.value) }}
                </span>
                <span class="text-[10px] text-slate-500">
                  {{ relationAttitudeLabel(relation.value) }}
                </span>
              </div>
            </div>
          </li>
        </ul>
      </div>

      <div
        class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3
            class="text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            Мои отношения
          </h3>
          <span class="text-[11px] text-slate-500">
            Видны всем на вкладке «Партия»
          </span>
        </div>

        <p
          v-if="personalRelations.length === 0"
          class="mt-3 text-xs text-slate-500"
        >
          Личных отношений пока нет
        </p>

        <ul
          v-else
          class="mt-3 space-y-2.5"
        >
          <li
            v-for="relation in personalRelations"
            :key="relation.id"
            class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
          >
            <form
              v-if="editingId === relation.id"
              class="space-y-3"
              @submit.prevent="submitEdit(relation.id)"
            >
              <div class="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    :for="`edit-player-rel-kind-${relation.id}`"
                    class="block text-xs font-medium text-slate-400"
                  >
                    Тип
                  </label>
                  <select
                    :id="`edit-player-rel-kind-${relation.id}`"
                    v-model="editKind"
                    class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="NPC">
                      Персонаж
                    </option>
                    <option value="FACTION">
                      Фракция
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    :for="`edit-player-rel-name-${relation.id}`"
                    class="block text-xs font-medium text-slate-400"
                  >
                    Название
                  </label>
                  <input
                    :id="`edit-player-rel-name-${relation.id}`"
                    v-model="editName"
                    type="text"
                    class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                </div>

                <div>
                  <label
                    :for="`edit-player-rel-value-${relation.id}`"
                    class="block text-xs font-medium text-slate-400"
                  >
                    Значение
                  </label>
                  <input
                    :id="`edit-player-rel-value-${relation.id}`"
                    v-model="editValue"
                    type="number"
                    step="1"
                    class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                  >
                </div>
              </div>

              <div>
                <label
                  :for="`edit-player-rel-comment-${relation.id}`"
                  class="block text-xs font-medium text-slate-400"
                >
                  Комментарий
                </label>
                <textarea
                  :id="`edit-player-rel-comment-${relation.id}`"
                  v-model="editComment"
                  rows="2"
                  class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <p
                v-if="editError"
                class="text-xs text-rose-300"
                role="alert"
              >
                {{ editError }}
              </p>

              <div class="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-700"
                  :disabled="playerStore.mutating"
                  @click="cancelEdit"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                  :disabled="playerStore.mutating"
                >
                  Сохранить
                </button>
              </div>
            </form>

            <div v-else>
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <h4 class="break-words text-sm font-semibold text-slate-100">
                      {{ relation.name }}
                    </h4>
                    <span
                      :class="[
                        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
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

                <div class="flex shrink-0 flex-col items-end gap-1">
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      class="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-sm font-bold text-slate-200 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
                      :disabled="playerStore.mutating"
                      :aria-label="`Уменьшить отношение с ${relation.name}`"
                      @click="adjustValue(relation, -1)"
                    >
                      −
                    </button>
                    <span
                      :data-relation-value="relation.value"
                      :class="[
                        'inline-flex min-w-12 items-center justify-center rounded-xl border px-2.5 py-1 text-sm font-bold tabular-nums',
                        relationValueBadgeClasses(relation.value),
                      ]"
                    >
                      {{ formatRelationValue(relation.value) }}
                    </span>
                    <button
                      type="button"
                      class="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-sm font-bold text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
                      :disabled="playerStore.mutating"
                      :aria-label="`Увеличить отношение с ${relation.name}`"
                      @click="adjustValue(relation, 1)"
                    >
                      +
                    </button>
                  </div>
                  <span class="text-[10px] text-slate-500">
                    {{ relationAttitudeLabel(relation.value) }}
                  </span>
                </div>
              </div>

              <div
                class="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-800/70 pt-2.5"
              >
                <button
                  type="button"
                  class="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-slate-100"
                  :disabled="playerStore.mutating"
                  @click="startEdit(relation)"
                >
                  Изменить
                </button>

                <template v-if="confirmDeleteId === relation.id">
                  <button
                    type="button"
                    class="rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
                    :disabled="playerStore.mutating"
                    @click="confirmDelete(relation.id)"
                  >
                    Подтвердить удаление
                  </button>
                  <button
                    type="button"
                    class="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
                    :disabled="playerStore.mutating"
                    @click="confirmDeleteId = null"
                  >
                    Отмена
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  class="rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-950/60"
                  :disabled="playerStore.mutating"
                  @click="confirmDeleteId = relation.id"
                >
                  Удалить
                </button>
              </div>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>
