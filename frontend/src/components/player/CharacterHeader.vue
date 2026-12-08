<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
  Character,
  CreateStatusEffectPayload,
  EffectKind,
  StatusEffect,
  UpdateStatusEffectPayload,
} from '../../types/api';
import {
  EFFECT_KIND_LABELS,
  effectBadgeClasses,
  effectDetailCardClasses,
  getCharacterInitials,
} from '../../utils/formatters';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const EFFECT_KINDS: EffectKind[] = ['BUFF', 'DEBUFF', 'NEUTRAL'];

const props = defineProps<{
  character: Character;
  mutating: boolean;
  uploadingAvatar: boolean;
  createEffect: (
    payload: CreateStatusEffectPayload,
  ) => Promise<StatusEffect | null>;
  updateEffect: (
    effectId: string,
    payload: UpdateStatusEffectPayload,
  ) => Promise<StatusEffect | null>;
  deleteEffect: (effectId: string) => Promise<boolean>;
}>();

const emit = defineEmits<{
  levelUp: [];
  uploadAvatar: [file: File];
}>();

const expandedEffectIds = ref<Set<string>>(new Set());
const avatarError = ref<string | null>(null);

const isCreatingEffect = ref(false);
const newEffectName = ref('');
const newEffectKind = ref<EffectKind>('NEUTRAL');
const newEffectDuration = ref('');
const newEffectDescription = ref('');

const editingEffectId = ref<string | null>(null);
const editEffectName = ref('');
const editEffectKind = ref<EffectKind>('NEUTRAL');
const editEffectDuration = ref('');
const editEffectDescription = ref('');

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
    if (editingEffectId.value === effectId) {
      editingEffectId.value = null;
    }
  } else {
    next.add(effectId);
  }
  expandedEffectIds.value = next;
}

function onAvatarFileChange(event: Event): void {
  avatarError.value = null;
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';

  if (!file) {
    return;
  }

  if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
    avatarError.value = 'Допустимые форматы аватара: JPEG, PNG или WebP';
    return;
  }

  if (file.size > MAX_AVATAR_BYTES) {
    avatarError.value = 'Размер файла не должен превышать 5 МБ';
    return;
  }

  emit('uploadAvatar', file);
}

function openCreateEffectForm(): void {
  editingEffectId.value = null;
  newEffectName.value = '';
  newEffectKind.value = 'NEUTRAL';
  newEffectDuration.value = '';
  newEffectDescription.value = '';
  isCreatingEffect.value = true;
}

function cancelCreateEffectForm(): void {
  isCreatingEffect.value = false;
}

async function submitCreateEffect(): Promise<void> {
  const name = newEffectName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const trimmedDuration = newEffectDuration.value.trim();
  const created = await props.createEffect({
    name,
    kind: newEffectKind.value,
    duration: trimmedDuration.length > 0 ? trimmedDuration : null,
    description: newEffectDescription.value,
  });

  if (created) {
    cancelCreateEffectForm();
  }
}

function startEditEffect(effect: StatusEffect): void {
  isCreatingEffect.value = false;
  editingEffectId.value = effect.id;
  editEffectName.value = effect.name;
  editEffectKind.value = effect.kind;
  editEffectDuration.value = effect.duration ?? '';
  editEffectDescription.value = effect.description;
}

function cancelEditEffect(): void {
  editingEffectId.value = null;
}

async function submitEditEffect(effectId: string): Promise<void> {
  const name = editEffectName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const trimmedDuration = editEffectDuration.value.trim();
  const updated = await props.updateEffect(effectId, {
    name,
    kind: editEffectKind.value,
    duration: trimmedDuration.length > 0 ? trimmedDuration : null,
    description: editEffectDescription.value,
  });

  if (updated) {
    cancelEditEffect();
  }
}

async function handleDeleteEffect(effectId: string): Promise<void> {
  const deleted = await props.deleteEffect(effectId);
  if (deleted) {
    const next = new Set(expandedEffectIds.value);
    next.delete(effectId);
    expandedEffectIds.value = next;
    if (editingEffectId.value === effectId) {
      editingEffectId.value = null;
    }
  }
}
</script>

<template>
  <header
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-start gap-4">
      <div class="shrink-0 text-center">
        <img
          v-if="character.avatarUrl"
          :src="character.avatarUrl"
          :alt="character.name"
          class="h-16 w-16 rounded-2xl border border-amber-500/30 object-cover shadow-md sm:h-20 sm:w-20"
        >
        <div
          v-else
          class="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-slate-800 text-xl font-bold tracking-wide text-amber-300 shadow-md sm:h-20 sm:w-20 sm:text-2xl"
          aria-hidden="true"
        >
          {{ initials }}
        </div>

        <label
          :for="`player-avatar-upload-${character.id}`"
          :class="[
            'mt-1.5 inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700',
            uploadingAvatar ? 'pointer-events-none opacity-50' : '',
          ]"
        >
          {{ uploadingAvatar ? 'Загрузка...' : character.avatarUrl ? 'Сменить' : 'Аватар' }}
        </label>
        <input
          :id="`player-avatar-upload-${character.id}`"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Загрузка аватара"
          class="sr-only"
          :disabled="uploadingAvatar"
          @change="onAvatarFileChange"
        >
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center justify-between gap-2">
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

          <button
            type="button"
            :disabled="mutating"
            class="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            @click="emit('levelUp')"
          >
            +1 уровень
          </button>
        </div>

        <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p
            v-if="character.statusEffects.length === 0 && !isCreatingEffect"
            class="text-xs text-slate-500"
          >
            Активных статус-эффектов нет
          </p>
          <span
            v-else
            class="text-xs font-medium text-slate-400"
          >
            Статус-эффекты
          </span>

          <button
            v-if="!isCreatingEffect"
            type="button"
            :disabled="mutating"
            class="inline-flex min-h-8 items-center rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
            @click="openCreateEffectForm"
          >
            + Добавить эффект
          </button>
        </div>
      </div>
    </div>

    <p
      v-if="avatarError"
      class="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
      role="alert"
    >
      {{ avatarError }}
    </p>

    <form
      v-if="isCreatingEffect"
      class="mt-4 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreateEffect"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label
            for="player-new-effect-name"
            class="block text-xs font-medium text-slate-300"
          >
            Название эффекта
          </label>
          <input
            id="player-new-effect-name"
            v-model="newEffectName"
            type="text"
            required
            placeholder="Например: Благословение"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-new-effect-kind"
            class="block text-xs font-medium text-slate-300"
          >
            Тип эффекта
          </label>
          <select
            id="player-new-effect-kind"
            v-model="newEffectKind"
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
            for="player-new-effect-duration"
            class="block text-xs font-medium text-slate-300"
          >
            Длительность
          </label>
          <input
            id="player-new-effect-duration"
            v-model="newEffectDuration"
            type="text"
            placeholder="Например: 3 хода"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>
      </div>

      <div>
        <label
          for="player-new-effect-description"
          class="block text-xs font-medium text-slate-300"
        >
          Описание эффекта
        </label>
        <textarea
          id="player-new-effect-description"
          v-model="newEffectDescription"
          rows="2"
          placeholder="Механика или пояснение..."
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          @click="cancelCreateEffectForm"
        >
          Отмена
        </button>
        <button
          type="submit"
          :disabled="mutating || newEffectName.trim().length === 0"
          class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Создать эффект
        </button>
      </div>
    </form>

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
          <form
            v-if="editingEffectId === effect.id"
            class="space-y-3"
            @submit.prevent="submitEditEffect(effect.id)"
          >
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  :for="`player-edit-effect-name-${effect.id}`"
                  class="block text-xs font-medium text-slate-300"
                >
                  Название эффекта
                </label>
                <input
                  :id="`player-edit-effect-name-${effect.id}`"
                  v-model="editEffectName"
                  type="text"
                  required
                  class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                >
              </div>

              <div>
                <label
                  :for="`player-edit-effect-kind-${effect.id}`"
                  class="block text-xs font-medium text-slate-300"
                >
                  Тип эффекта
                </label>
                <select
                  :id="`player-edit-effect-kind-${effect.id}`"
                  v-model="editEffectKind"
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
                  :for="`player-edit-effect-duration-${effect.id}`"
                  class="block text-xs font-medium text-slate-300"
                >
                  Длительность
                </label>
                <input
                  :id="`player-edit-effect-duration-${effect.id}`"
                  v-model="editEffectDuration"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                >
              </div>
            </div>

            <div>
              <label
                :for="`player-edit-effect-desc-${effect.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Описание эффекта
              </label>
              <textarea
                :id="`player-edit-effect-desc-${effect.id}`"
                v-model="editEffectDescription"
                rows="2"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                :disabled="mutating"
                class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
                @click="cancelEditEffect"
              >
                Отмена
              </button>
              <button
                type="submit"
                :disabled="mutating || editEffectName.trim().length === 0"
                class="min-h-8 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Сохранить эффект
              </button>
            </div>
          </form>

          <template v-else>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="font-semibold text-slate-100">{{ effect.name }}</span>
                <span class="ml-2 text-xs text-slate-400">
                  {{ EFFECT_KIND_LABELS[effect.kind] }}
                  <template v-if="effect.duration">
                    · Длительность: {{ effect.duration }}
                  </template>
                </span>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  :disabled="mutating"
                  :aria-label="`Редактировать эффект ${effect.name}`"
                  class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
                  @click="startEditEffect(effect)"
                >
                  Редактировать
                </button>
                <button
                  type="button"
                  :disabled="mutating"
                  :aria-label="`Удалить эффект ${effect.name}`"
                  class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                  @click="handleDeleteEffect(effect.id)"
                >
                  Удалить
                </button>
              </div>
            </div>
            <p class="mt-1.5 break-words text-xs leading-relaxed text-slate-300">
              {{ effect.description || 'Описание отсутствует' }}
            </p>
          </template>
        </div>
      </div>
    </div>
  </header>
</template>
