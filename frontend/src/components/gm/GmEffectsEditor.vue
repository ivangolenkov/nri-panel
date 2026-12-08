<script setup lang="ts">
import { ref } from 'vue';
import type {
  CreateStatusEffectPayload,
  EffectKind,
  StatusEffect,
  UpdateStatusEffectPayload,
} from '../../types/api';
import {
  EFFECT_KIND_LABELS,
  effectBadgeClasses,
} from '../../utils/formatters';

const EFFECT_KINDS: EffectKind[] = ['BUFF', 'DEBUFF', 'NEUTRAL'];

const props = defineProps<{
  effects: StatusEffect[];
  mutating: boolean;
  createEffect: (
    payload: CreateStatusEffectPayload,
  ) => Promise<StatusEffect | null>;
  updateEffect: (
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ) => Promise<StatusEffect | null>;
  deleteEffect: (effectId: string) => Promise<boolean>;
}>();

const isCreating = ref(false);
const newName = ref('');
const newKind = ref<EffectKind>('NEUTRAL');
const newDuration = ref('');
const newDescription = ref('');

const editingEffectId = ref<string | null>(null);
const editName = ref('');
const editKind = ref<EffectKind>('NEUTRAL');
const editDuration = ref('');
const editDescription = ref('');

function openCreateForm(): void {
  editingEffectId.value = null;
  newName.value = '';
  newKind.value = 'NEUTRAL';
  newDuration.value = '';
  newDescription.value = '';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
}

async function submitCreate(): Promise<void> {
  const name = newName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const trimmedDuration = newDuration.value.trim();
  const created = await props.createEffect({
    name,
    kind: newKind.value,
    duration: trimmedDuration.length > 0 ? trimmedDuration : null,
    description: newDescription.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(effect: StatusEffect): void {
  isCreating.value = false;
  editingEffectId.value = effect.id;
  editName.value = effect.name;
  editKind.value = effect.kind;
  editDuration.value = effect.duration ?? '';
  editDescription.value = effect.description;
}

function cancelEdit(): void {
  editingEffectId.value = null;
}

async function submitEdit(effectId: string): Promise<void> {
  const name = editName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const trimmedDuration = editDuration.value.trim();
  const updated = await props.updateEffect(effectId, {
    name,
    kind: editKind.value,
    duration: trimmedDuration.length > 0 ? trimmedDuration : null,
    description: editDescription.value,
  });

  if (updated) {
    cancelEdit();
  }
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Статус-эффекты
      </h3>
      <button
        v-if="!isCreating"
        type="button"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
        @click="openCreateForm"
      >
        + Добавить эффект
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreate"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label
            for="new-effect-name"
            class="block text-xs font-medium text-slate-300"
          >
            Название эффекта
          </label>
          <input
            id="new-effect-name"
            v-model="newName"
            type="text"
            required
            placeholder="Например: Благословение"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="new-effect-kind"
            class="block text-xs font-medium text-slate-300"
          >
            Тип эффекта
          </label>
          <select
            id="new-effect-kind"
            v-model="newKind"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
            <option
              v-for="kind in EFFECT_KINDS"
              :key="kind"
              :value="kind"
            >
              {{ EFFECT_KIND_LABELS[kind] }}
            </option>
          </select>
        </div>

        <div>
          <label
            for="new-effect-duration"
            class="block text-xs font-medium text-slate-300"
          >
            Длительность
          </label>
          <input
            id="new-effect-duration"
            v-model="newDuration"
            type="text"
            placeholder="Например: 3 хода"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>
      </div>

      <div>
        <label
          for="new-effect-description"
          class="block text-xs font-medium text-slate-300"
        >
          Описание эффекта
        </label>
        <textarea
          id="new-effect-description"
          v-model="newDescription"
          rows="2"
          placeholder="Механика или пояснение для игрока..."
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          @click="cancelCreateForm"
        >
          Отмена
        </button>
        <button
          type="submit"
          :disabled="mutating || newName.trim().length === 0"
          class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Создать эффект
        </button>
      </div>
    </form>

    <p
      v-if="effects.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Активных статус-эффектов нет
    </p>

    <ul
      v-else-if="effects.length > 0"
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="effect in effects"
        :key="effect.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <form
          v-if="editingEffectId === effect.id"
          class="space-y-3"
          @submit.prevent="submitEdit(effect.id)"
        >
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                :for="`edit-effect-name-${effect.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Название эффекта
              </label>
              <input
                :id="`edit-effect-name-${effect.id}`"
                v-model="editName"
                type="text"
                required
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>

            <div>
              <label
                :for="`edit-effect-kind-${effect.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Тип эффекта
              </label>
              <select
                :id="`edit-effect-kind-${effect.id}`"
                v-model="editKind"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
                <option
                  v-for="kind in EFFECT_KINDS"
                  :key="kind"
                  :value="kind"
                >
                  {{ EFFECT_KIND_LABELS[kind] }}
                </option>
              </select>
            </div>

            <div>
              <label
                :for="`edit-effect-duration-${effect.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Длительность
              </label>
              <input
                :id="`edit-effect-duration-${effect.id}`"
                v-model="editDuration"
                type="text"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>
          </div>

          <div>
            <label
              :for="`edit-effect-desc-${effect.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Описание эффекта
            </label>
            <textarea
              :id="`edit-effect-desc-${effect.id}`"
              v-model="editDescription"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              :disabled="mutating"
              class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
              @click="cancelEdit"
            >
              Отмена
            </button>
            <button
              type="submit"
              :disabled="mutating || editName.trim().length === 0"
              class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Сохранить
            </button>
          </div>
        </form>

        <div
          v-else
          class="flex flex-wrap items-start justify-between gap-3"
        >
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span
                :class="[
                  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
                  effectBadgeClasses(effect.kind),
                ]"
              >
                {{ effect.name }}
              </span>
              <span class="text-xs text-slate-400">
                {{ EFFECT_KIND_LABELS[effect.kind] }}
                <template v-if="effect.duration">
                  · {{ effect.duration }}
                </template>
              </span>
            </div>
            <p
              v-if="effect.description.trim().length > 0"
              class="mt-1.5 break-words text-xs leading-relaxed text-slate-300"
            >
              {{ effect.description }}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              :disabled="mutating"
              class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
              @click="startEdit(effect)"
            >
              Редактировать
            </button>
            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Удалить эффект ${effect.name}`"
              class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              @click="deleteEffect(effect.id)"
            >
              Удалить
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
