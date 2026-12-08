<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { GmCharacter, UpdateCharacterPayload } from '../../types/api';
import { parseIntegerInput } from '../../utils/formatters';
import StatsWheel from '../shared/StatsWheel.vue';

const props = defineProps<{
  character: GmCharacter;
  mutating: boolean;
  saveCharacter: (
    characterId: string,
    payload: UpdateCharacterPayload,
  ) => Promise<GmCharacter | null>;
}>();

const nameInput = ref('');
const levelInput = ref<string | number>('1');
const strengthInput = ref<string | number>('1');
const agilityInput = ref<string | number>('1');
const magicInput = ref<string | number>('1');
const unspentInput = ref<string | number>('0');
const validationError = ref<string | null>(null);
const savedHint = ref(false);

const previewStrength = computed(
  () => parseIntegerInput(strengthInput.value) ?? props.character.strength,
);
const previewMagic = computed(
  () => parseIntegerInput(magicInput.value) ?? props.character.magic,
);
const previewAgility = computed(
  () => parseIntegerInput(agilityInput.value) ?? props.character.agility,
);

function syncFromCharacter(char: GmCharacter): void {
  nameInput.value = char.name;
  levelInput.value = String(char.level);
  strengthInput.value = String(char.strength);
  agilityInput.value = String(char.agility);
  magicInput.value = String(char.magic);
  unspentInput.value = String(char.unspentStatPoints);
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
    syncFromCharacter(props.character);
  },
  { immediate: true },
);

function parseIntegerField(
  raw: string | number,
  fieldLabel: string,
): number | null {
  const parsed = parseIntegerInput(raw);
  if (parsed === null) {
    validationError.value = `Поле «${fieldLabel}» должно быть целым числом`;
    return null;
  }
  return parsed;
}

async function submitStats(): Promise<void> {
  if (props.mutating) {
    return;
  }

  validationError.value = null;
  savedHint.value = false;

  const trimmedName = nameInput.value.trim();
  if (trimmedName.length === 0) {
    validationError.value = 'Имя персонажа не может быть пустым';
    return;
  }

  const level = parseIntegerField(levelInput.value, 'Уровень');
  const strength = parseIntegerField(strengthInput.value, 'Сила');
  const agility = parseIntegerField(agilityInput.value, 'Ловкость');
  const magic = parseIntegerField(magicInput.value, 'Магия');
  const unspentStatPoints = parseIntegerField(
    unspentInput.value,
    'Свободные очки',
  );

  if (
    level === null ||
    strength === null ||
    agility === null ||
    magic === null ||
    unspentStatPoints === null
  ) {
    return;
  }

  const updated = await props.saveCharacter(props.character.id, {
    name: trimmedName,
    level,
    strength,
    agility,
    magic,
    unspentStatPoints,
  });

  if (updated) {
    savedHint.value = true;
  }
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Основные параметры и характеристики
      </h3>
      <span
        v-if="savedHint"
        class="text-xs font-medium text-emerald-300"
      >
        Изменения сохранены
      </span>
    </div>

    <div class="mt-3 grid grid-cols-1 items-center gap-5 xl:grid-cols-[224px_minmax(0,1fr)]">
      <div class="flex justify-center">
        <StatsWheel
          :strength="previewStrength"
          :magic="previewMagic"
          :agility="previewAgility"
          compact
        />
      </div>

      <form
        class="space-y-4"
        @submit.prevent="submitStats"
      >
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div class="sm:col-span-2 lg:col-span-1">
            <label
              for="gm-char-name"
              class="block text-xs font-medium text-slate-300"
            >
              Имя персонажа
            </label>
            <input
              id="gm-char-name"
              v-model="nameInput"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="gm-char-level"
              class="block text-xs font-medium text-slate-300"
            >
              Уровень
            </label>
            <input
              id="gm-char-level"
              v-model="levelInput"
              type="number"
              step="1"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="gm-char-unspent"
              class="block text-xs font-medium text-slate-300"
            >
              Свободные очки
            </label>
            <input
              id="gm-char-unspent"
              v-model="unspentInput"
              type="number"
              step="1"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="gm-char-strength"
              class="block text-xs font-medium text-red-300"
            >
              Сила
            </label>
            <input
              id="gm-char-strength"
              v-model="strengthInput"
              type="number"
              step="1"
              class="mt-1 w-full rounded-lg border border-red-500/40 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-red-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="gm-char-agility"
              class="block text-xs font-medium text-green-300"
            >
              Ловкость
            </label>
            <input
              id="gm-char-agility"
              v-model="agilityInput"
              type="number"
              step="1"
              class="mt-1 w-full rounded-lg border border-green-500/40 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-green-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              for="gm-char-magic"
              class="block text-xs font-medium text-blue-300"
            >
              Магия
            </label>
            <input
              id="gm-char-magic"
              v-model="magicInput"
              type="number"
              step="1"
              class="mt-1 w-full rounded-lg border border-blue-500/40 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-blue-400 focus:outline-none"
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

        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs text-slate-500">
            Допускаются любые целые числа, включая 0 и отрицательные значения.
          </span>
          <button
            type="submit"
            :disabled="mutating"
            class="min-h-10 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Сохранить параметры
          </button>
        </div>
      </form>
    </div>
  </section>
</template>
