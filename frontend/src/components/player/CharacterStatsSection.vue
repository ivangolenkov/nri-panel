<script setup lang="ts">
import { ref, watch } from 'vue';
import type {
  Character,
  StatName,
  UpdateCharacterPayload,
} from '../../types/api';
import { parseIntegerInput } from '../../utils/formatters';
import StatsWheel from '../shared/StatsWheel.vue';

const props = defineProps<{
  character: Character;
  spending: boolean;
  mutating: boolean;
  saveCharacter: (
    payload: UpdateCharacterPayload,
  ) => Promise<Character | null>;
}>();

const emit = defineEmits<{
  selectStat: [stat: StatName];
}>();

const isEditing = ref(false);
const nameInput = ref('');
const levelInput = ref<string | number>('1');
const unspentInput = ref<string | number>('0');
const strengthInput = ref<string | number>('1');
const agilityInput = ref<string | number>('1');
const magicInput = ref<string | number>('1');
const validationError = ref<string | null>(null);

function syncFromCharacter(char: Character): void {
  nameInput.value = char.name;
  levelInput.value = String(char.level);
  unspentInput.value = String(char.unspentStatPoints);
  strengthInput.value = String(char.strength);
  agilityInput.value = String(char.agility);
  magicInput.value = String(char.magic);
  validationError.value = null;
}

watch(
  () => [
    props.character.id,
    props.character.name,
    props.character.level,
    props.character.strength,
    props.character.agility,
    props.character.magic,
    props.character.unspentStatPoints,
  ],
  () => {
    if (!isEditing.value) {
      syncFromCharacter(props.character);
    }
  },
  { immediate: true },
);

function openEditForm(): void {
  syncFromCharacter(props.character);
  isEditing.value = true;
}

function cancelEditForm(): void {
  isEditing.value = false;
  validationError.value = null;
}

function parseField(raw: string | number, label: string): number | null {
  const parsed = parseIntegerInput(raw);
  if (parsed === null) {
    validationError.value = `Поле «${label}» должно быть целым числом`;
    return null;
  }
  return parsed;
}

async function submitEdit(): Promise<void> {
  if (props.mutating) {
    return;
  }

  validationError.value = null;
  const trimmedName = nameInput.value.trim();
  if (trimmedName.length === 0) {
    validationError.value = 'Имя персонажа не может быть пустым';
    return;
  }

  const level = parseField(levelInput.value, 'Уровень');
  const unspentStatPoints = parseField(unspentInput.value, 'Свободные очки');
  const strength = parseField(strengthInput.value, 'Сила');
  const agility = parseField(agilityInput.value, 'Ловкость');
  const magic = parseField(magicInput.value, 'Магия');

  if (
    level === null ||
    unspentStatPoints === null ||
    strength === null ||
    agility === null ||
    magic === null
  ) {
    return;
  }

  const updated = await props.saveCharacter({
    name: trimmedName,
    level,
    unspentStatPoints,
    strength,
    agility,
    magic,
  });

  if (updated) {
    isEditing.value = false;
  }
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Характеристики
      </h2>

      <button
        v-if="!isEditing"
        type="button"
        :disabled="mutating"
        class="inline-flex min-h-8 items-center rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
        @click="openEditForm"
      >
        Редактировать параметры
      </button>
    </div>

    <div
      v-if="character.unspentStatPoints > 0"
      class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-200"
      role="status"
    >
      <span class="font-medium">
        Доступно очков характеристик:
        <strong class="font-bold text-amber-300">{{
          character.unspentStatPoints
        }}</strong>
      </span>
      <span class="text-xs text-amber-300/80">
        Нажмите +, чтобы распределить
      </span>
    </div>

    <div class="mt-4 flex flex-col items-center">
      <StatsWheel
        :strength="character.strength"
        :magic="character.magic"
        :agility="character.agility"
        :can-spend="character.unspentStatPoints > 0"
        :spending="spending"
        @select-stat="emit('selectStat', $event)"
      />
    </div>

    <form
      v-if="isEditing"
      class="mt-5 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitEdit"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div class="sm:col-span-2 lg:col-span-1">
          <label
            for="player-char-name"
            class="block text-xs font-medium text-slate-300"
          >
            Имя персонажа
          </label>
          <input
            id="player-char-name"
            v-model="nameInput"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-char-level"
            class="block text-xs font-medium text-slate-300"
          >
            Уровень
          </label>
          <input
            id="player-char-level"
            v-model="levelInput"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-char-unspent"
            class="block text-xs font-medium text-slate-300"
          >
            Свободные очки
          </label>
          <input
            id="player-char-unspent"
            v-model="unspentInput"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-char-strength"
            class="block text-xs font-medium text-red-300"
          >
            Сила
          </label>
          <input
            id="player-char-strength"
            v-model="strengthInput"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-red-500/40 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-red-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-char-magic"
            class="block text-xs font-medium text-blue-300"
          >
            Магия
          </label>
          <input
            id="player-char-magic"
            v-model="magicInput"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-blue-500/40 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-blue-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-char-agility"
            class="block text-xs font-medium text-green-300"
          >
            Ловкость
          </label>
          <input
            id="player-char-agility"
            v-model="agilityInput"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-green-500/40 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-green-400 focus:outline-none"
          >
        </div>
      </div>

      <p
        v-if="validationError"
        class="text-xs text-rose-300"
        role="alert"
      >
        {{ validationError }}
      </p>

      <div class="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
          @click="cancelEditForm"
        >
          Отмена
        </button>
        <button
          type="submit"
          :disabled="mutating"
          class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Сохранить параметры
        </button>
      </div>
    </form>
  </section>
</template>
