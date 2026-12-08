<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import type { GmCharacter } from '../../types/api';
import { getCharacterInitials } from '../../utils/formatters';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const props = defineProps<{
  character: GmCharacter;
  mutating: boolean;
  uploadingAvatar: boolean;
}>();

const emit = defineEmits<{
  levelUp: [];
  regenerateToken: [];
  deleteCharacter: [];
  uploadAvatar: [file: File];
}>();

const fileInputRef = ref<HTMLInputElement | null>(null);
const avatarError = ref<string | null>(null);
const copied = ref(false);
const confirmingRegenerate = ref(false);
const confirmingDelete = ref(false);

let copyTimeoutId: ReturnType<typeof setTimeout> | null = null;

const initials = computed(() => getCharacterInitials(props.character.name));

const playerLink = computed(() => {
  const origin =
    typeof window !== 'undefined' && window.location ? window.location.origin : '';
  return `${origin}/c/${props.character.accessToken}`;
});

function clearCopyTimer(): void {
  if (copyTimeoutId !== null) {
    clearTimeout(copyTimeoutId);
    copyTimeoutId = null;
  }
}

watch(
  () => props.character.id,
  () => {
    avatarError.value = null;
    copied.value = false;
    confirmingRegenerate.value = false;
    confirmingDelete.value = false;
    clearCopyTimer();
  },
);

onUnmounted(() => {
  clearCopyTimer();
});

async function copyPlayerLink(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(playerLink.value);
    }
    copied.value = true;
    clearCopyTimer();
    copyTimeoutId = setTimeout(() => {
      copied.value = false;
    }, 2500);
  } catch {
    copied.value = false;
  }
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

function requestRegenerate(): void {
  confirmingDelete.value = false;
  confirmingRegenerate.value = true;
}

function confirmRegenerate(): void {
  confirmingRegenerate.value = false;
  emit('regenerateToken');
}

function requestDelete(): void {
  confirmingRegenerate.value = false;
  confirmingDelete.value = true;
}

function confirmDelete(): void {
  confirmingDelete.value = false;
  emit('deleteCharacter');
}
</script>

<template>
  <header
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div class="flex items-start gap-4">
        <div class="shrink-0 text-center">
          <img
            v-if="character.avatarUrl"
            :src="character.avatarUrl"
            :alt="character.name"
            class="h-20 w-20 rounded-2xl border border-amber-500/30 object-cover shadow-md"
          >
          <div
            v-else
            class="flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-slate-800 text-2xl font-bold tracking-wide text-amber-300 shadow-md"
            aria-hidden="true"
          >
            {{ initials }}
          </div>

          <label
            :for="`avatar-upload-${character.id}`"
            :class="[
              'mt-2 inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700',
              uploadingAvatar ? 'pointer-events-none opacity-50' : '',
            ]"
          >
            {{ uploadingAvatar ? 'Загрузка...' : character.avatarUrl ? 'Сменить аватар' : 'Загрузить аватар' }}
          </label>
          <input
            :id="`avatar-upload-${character.id}`"
            ref="fileInputRef"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Загрузка аватара"
            class="sr-only"
            :disabled="uploadingAvatar"
            @change="onAvatarFileChange"
          >
        </div>

        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="break-words text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
              {{ character.name }}
            </h2>
            <span
              class="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300"
            >
              Уровень {{ character.level }}
            </span>
          </div>

          <p class="mt-1.5 text-xs text-slate-400">
            Свободных очков характеристик:
            <strong class="font-semibold text-slate-200">{{
              character.unspentStatPoints
            }}</strong>
          </p>

          <div class="mt-3 flex flex-wrap items-center gap-2">
            <code
              class="max-w-full truncate rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300"
            >
              {{ playerLink }}
            </code>
            <button
              type="button"
              class="min-h-8 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
              @click="copyPlayerLink"
            >
              {{ copied ? 'Скопировано' : 'Копировать ссылку' }}
            </button>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 sm:justify-end">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-10 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('levelUp')"
        >
          +1 уровень
        </button>

        <button
          type="button"
          :disabled="mutating"
          class="min-h-10 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          @click="requestRegenerate"
        >
          Перевыпустить токен
        </button>

        <button
          type="button"
          :disabled="mutating"
          class="min-h-10 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
          @click="requestDelete"
        >
          Удалить персонажа
        </button>
      </div>
    </div>

    <p
      v-if="avatarError"
      class="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
      role="alert"
    >
      {{ avatarError }}
    </p>

    <div
      v-if="confirmingRegenerate"
      class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-3"
    >
      <p class="text-xs leading-relaxed text-amber-200">
        Старая ссылка игрока сразу перестанет работать, а активное подключение будет закрыто. Перевыпустить токен?
      </p>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          @click="confirmingRegenerate = false"
        >
          Отмена
        </button>
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          @click="confirmRegenerate"
        >
          Подтвердить перевыпуск
        </button>
      </div>
    </div>

    <div
      v-if="confirmingDelete"
      class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-3"
    >
      <p class="text-xs leading-relaxed text-rose-200">
        Удалить персонажа «{{ character.name }}» и все его навыки, заклинания, инвентарь и заметки? Это действие необратимо.
      </p>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          @click="confirmingDelete = false"
        >
          Отмена
        </button>
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          @click="confirmDelete"
        >
          Подтвердить удаление
        </button>
      </div>
    </div>
  </header>
</template>
