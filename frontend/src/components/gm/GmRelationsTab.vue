<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useGmStore } from '../../stores/gm';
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

const GLOBAL_OWNER_VALUE = '__GLOBAL__';

const gmStore = useGmStore();

const scopeFilter = ref<string>('ALL');
const kindFilter = ref<KindFilter>('ALL');

const createOwner = ref<string>(GLOBAL_OWNER_VALUE);
const createKind = ref<RelationTargetKind>('NPC');
const createName = ref('');
const createValue = ref<string | number>('0');
const createComment = ref('');
const createError = ref<string | null>(null);

const editingId = ref<string | null>(null);
const editOwner = ref<string>(GLOBAL_OWNER_VALUE);
const editKind = ref<RelationTargetKind>('NPC');
const editName = ref('');
const editValue = ref<string | number>('0');
const editComment = ref('');
const editError = ref<string | null>(null);

const confirmDeleteId = ref<string | null>(null);

onMounted(() => {
  void gmStore.loadRelations(undefined, {
    silent: gmStore.relationsInitialized,
  });
});

const characterNameById = computed(() => {
  const map = new Map<string, string>();
  for (const char of gmStore.characters) {
    map.set(char.id, char.name);
  }
  return map;
});

const filteredRelations = computed(() =>
  gmStore.relations.filter((rel) => {
    if (kindFilter.value !== 'ALL' && rel.kind !== kindFilter.value) {
      return false;
    }
    if (scopeFilter.value === 'ALL') {
      return true;
    }
    if (scopeFilter.value === GLOBAL_OWNER_VALUE) {
      return rel.isGlobal;
    }
    return !rel.isGlobal && rel.characterId === scopeFilter.value;
  }),
);

function ownerLabel(relation: Relation): string {
  if (relation.isGlobal) {
    return 'Вся партия';
  }
  if (!relation.characterId) {
    return 'Персонаж';
  }
  return characterNameById.value.get(relation.characterId) ?? 'Персонаж';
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

  const isGlobal = createOwner.value === GLOBAL_OWNER_VALUE;
  const characterId = isGlobal ? null : createOwner.value;

  if (!isGlobal && !characterId) {
    createError.value = 'Выберите персонажа или режим «Для всей партии»';
    return;
  }

  createError.value = null;
  const created = await gmStore.createRelation({
    kind: createKind.value,
    name: trimmedName,
    value: parsedValue,
    comment: createComment.value.trim(),
    isGlobal,
    characterId,
  });

  if (created) {
    createName.value = '';
    createValue.value = '0';
    createComment.value = '';
  }
}

function startEdit(relation: Relation): void {
  confirmDeleteId.value = null;
  editingId.value = relation.id;
  editOwner.value = relation.isGlobal
    ? GLOBAL_OWNER_VALUE
    : (relation.characterId ?? GLOBAL_OWNER_VALUE);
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

  const isGlobal = editOwner.value === GLOBAL_OWNER_VALUE;
  const characterId = isGlobal ? null : editOwner.value;

  editError.value = null;
  const updated = await gmStore.updateRelation(relationId, {
    kind: editKind.value,
    name: trimmedName,
    value: parsedValue,
    comment: editComment.value.trim(),
    isGlobal,
    characterId,
  });

  if (updated) {
    cancelEdit();
  }
}

async function adjustValue(relation: Relation, delta: number): Promise<void> {
  await gmStore.updateRelation(relation.id, {
    value: relation.value + delta,
  });
}

async function confirmDelete(relationId: string): Promise<void> {
  const deleted = await gmStore.deleteRelation(relationId);
  if (deleted) {
    confirmDeleteId.value = null;
    if (editingId.value === relationId) {
      editingId.value = null;
    }
  }
}
</script>

<template>
  <section class="grid gap-5 lg:grid-cols-[340px_1fr]">
    <aside
      class="h-fit rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg sm:p-5"
    >
      <h2 class="text-sm font-semibold uppercase tracking-wider text-amber-300">
        Новое отношение
      </h2>
      <p class="mt-1 text-xs text-slate-400">
        Общие отношения партии видят все игроки (только чтение). Личные отношения
        может править и сам игрок.
      </p>

      <form
        class="mt-4 space-y-3"
        @submit.prevent="submitCreate"
      >
        <div>
          <label
            for="gm-relation-owner"
            class="block text-xs font-medium text-slate-400"
          >
            Чьё отношение
          </label>
          <select
            id="gm-relation-owner"
            v-model="createOwner"
            class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
          >
            <option :value="GLOBAL_OWNER_VALUE">
              Для всей партии (общие)
            </option>
            <option
              v-for="char in gmStore.characters"
              :key="char.id"
              :value="char.id"
            >
              {{ char.name }}
            </option>
          </select>
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label
              for="gm-relation-kind"
              class="block text-xs font-medium text-slate-400"
            >
              Тип
            </label>
            <select
              id="gm-relation-kind"
              v-model="createKind"
              class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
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
              for="gm-relation-value"
              class="block text-xs font-medium text-slate-400"
            >
              Значение
            </label>
            <input
              id="gm-relation-value"
              v-model="createValue"
              type="number"
              step="1"
              class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
            >
          </div>
        </div>

        <div>
          <label
            for="gm-relation-name"
            class="block text-xs font-medium text-slate-400"
          >
            Название
          </label>
          <input
            id="gm-relation-name"
            v-model="createName"
            type="text"
            placeholder="Например, Королевская стража"
            class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="gm-relation-comment"
            class="block text-xs font-medium text-slate-400"
          >
            Комментарий
          </label>
          <textarea
            id="gm-relation-comment"
            v-model="createComment"
            rows="3"
            placeholder="Контекст, причины дружелюбия или враждебности..."
            class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <p
          v-if="createError"
          class="text-xs text-rose-300"
          role="alert"
        >
          {{ createError }}
        </p>

        <button
          type="submit"
          class="min-h-10 w-full rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          :disabled="gmStore.mutating"
        >
          Добавить отношение
        </button>
      </form>
    </aside>

    <div class="space-y-4">
      <div
        class="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              class="text-sm font-semibold uppercase tracking-wider text-slate-300"
            >
              Отношения с миром ({{ filteredRelations.length }})
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              + дружелюбие · 0 нейтрально · − враждебность
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="scopeFilter"
              aria-label="Фильтр по принадлежности"
              class="min-h-9 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-amber-500 focus:outline-none"
            >
              <option value="ALL">
                Все владельцы
              </option>
              <option :value="GLOBAL_OWNER_VALUE">
                Вся партия
              </option>
              <option
                v-for="char in gmStore.characters"
                :key="char.id"
                :value="char.id"
              >
                {{ char.name }}
              </option>
            </select>

            <div
              class="flex rounded-xl border border-slate-800 bg-slate-950 p-0.5"
              role="group"
              aria-label="Фильтр по типу"
            >
              <button
                type="button"
                :aria-pressed="kindFilter === 'ALL'"
                :class="[
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                  kindFilter === 'ALL'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800',
                ]"
                @click="kindFilter = 'ALL'"
              >
                Все
              </button>
              <button
                type="button"
                :aria-pressed="kindFilter === 'NPC'"
                :class="[
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                  kindFilter === 'NPC'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800',
                ]"
                @click="kindFilter = 'NPC'"
              >
                Персонажи
              </button>
              <button
                type="button"
                :aria-pressed="kindFilter === 'FACTION'"
                :class="[
                  'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                  kindFilter === 'FACTION'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800',
                ]"
                @click="kindFilter = 'FACTION'"
              >
                Фракции
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="gmStore.relationsLoading && !gmStore.relationsInitialized"
        class="rounded-2xl border border-slate-800 bg-slate-900/95 p-8 text-center text-sm text-slate-400"
        role="status"
      >
        Загрузка отношений...
      </div>

      <div
        v-else-if="filteredRelations.length === 0"
        class="rounded-2xl border border-slate-800 bg-slate-900/95 p-8 text-center text-sm text-slate-400"
      >
        Отношений по выбранным фильтрам нет
      </div>

      <ul
        v-else
        class="space-y-3"
      >
        <li
          v-for="relation in filteredRelations"
          :key="relation.id"
          class="rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-md"
        >
          <form
            v-if="editingId === relation.id"
            class="space-y-3"
            @submit.prevent="submitEdit(relation.id)"
          >
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  :for="`edit-gm-rel-owner-${relation.id}`"
                  class="block text-xs font-medium text-slate-400"
                >
                  Чьё отношение
                </label>
                <select
                  :id="`edit-gm-rel-owner-${relation.id}`"
                  v-model="editOwner"
                  class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                >
                  <option :value="GLOBAL_OWNER_VALUE">
                    Для всей партии (общие)
                  </option>
                  <option
                    v-for="char in gmStore.characters"
                    :key="char.id"
                    :value="char.id"
                  >
                    {{ char.name }}
                  </option>
                </select>
              </div>

              <div>
                <label
                  :for="`edit-gm-rel-kind-${relation.id}`"
                  class="block text-xs font-medium text-slate-400"
                >
                  Тип
                </label>
                <select
                  :id="`edit-gm-rel-kind-${relation.id}`"
                  v-model="editKind"
                  class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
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
                  :for="`edit-gm-rel-name-${relation.id}`"
                  class="block text-xs font-medium text-slate-400"
                >
                  Название
                </label>
                <input
                  :id="`edit-gm-rel-name-${relation.id}`"
                  v-model="editName"
                  type="text"
                  class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                >
              </div>

              <div>
                <label
                  :for="`edit-gm-rel-value-${relation.id}`"
                  class="block text-xs font-medium text-slate-400"
                >
                  Значение
                </label>
                <input
                  :id="`edit-gm-rel-value-${relation.id}`"
                  v-model="editValue"
                  type="number"
                  step="1"
                  class="mt-1 min-h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
                >
              </div>
            </div>

            <div>
              <label
                :for="`edit-gm-rel-comment-${relation.id}`"
                class="block text-xs font-medium text-slate-400"
              >
                Комментарий
              </label>
              <textarea
                :id="`edit-gm-rel-comment-${relation.id}`"
                v-model="editComment"
                rows="2"
                class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-500 focus:outline-none"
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
                class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                :disabled="gmStore.mutating"
                @click="cancelEdit"
              >
                Отмена
              </button>
              <button
                type="submit"
                class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                :disabled="gmStore.mutating"
              >
                Сохранить
              </button>
            </div>
          </form>

          <div v-else>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="break-words text-base font-bold text-slate-100">
                    {{ relation.name }}
                  </h3>
                  <span
                    :class="[
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      relationKindBadgeClasses(relation.kind),
                    ]"
                  >
                    {{ RELATION_KIND_LABELS[relation.kind] }}
                  </span>
                  <span
                    :class="[
                      'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                      relation.isGlobal
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                        : 'border-slate-700 bg-slate-800 text-slate-300',
                    ]"
                  >
                    {{ ownerLabel(relation) }}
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
                    :disabled="gmStore.mutating"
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
                    :disabled="gmStore.mutating"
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
                :disabled="gmStore.mutating"
                @click="startEdit(relation)"
              >
                Изменить
              </button>

              <template v-if="confirmDeleteId === relation.id">
                <button
                  type="button"
                  class="rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
                  :disabled="gmStore.mutating"
                  @click="confirmDelete(relation.id)"
                >
                  Подтвердить удаление
                </button>
                <button
                  type="button"
                  class="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
                  :disabled="gmStore.mutating"
                  @click="confirmDeleteId = null"
                >
                  Отмена
                </button>
              </template>
              <button
                v-else
                type="button"
                class="rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-950/60"
                :disabled="gmStore.mutating"
                @click="confirmDeleteId = relation.id"
              >
                Удалить
              </button>
            </div>
          </div>
        </li>
      </ul>
    </div>
  </section>
</template>
