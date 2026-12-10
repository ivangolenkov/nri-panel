<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useGmStore } from '../../stores/gm';
import type {
  RestoreSessionResult,
  SessionSnapshot,
} from '../../types/api';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  close: [];
  restored: [result: RestoreSessionResult];
}>();

const gmStore = useGmStore();

const fileInputRef = ref<HTMLInputElement | null>(null);
const selectedFileName = ref<string | null>(null);
const parsedSnapshot = ref<SessionSnapshot | null>(null);
const localError = ref<string | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetState();
    }
  },
);

const previewSummary = computed(() => {
  const snapshot = parsedSnapshot.value;
  if (!snapshot) {
    return null;
  }

  const characterNames = snapshot.characters
    .map((char) => (typeof char.name === 'string' ? char.name.trim() : ''))
    .filter((name) => name.length > 0);
  const avatarsCount = snapshot.characters.filter(
    (char) =>
      typeof char.avatarDataUrl === 'string' && char.avatarDataUrl.length > 0,
  ).length;

  let formattedExportedAt: string | null = null;
  if (snapshot.exportedAt) {
    const parsedDate = new Date(snapshot.exportedAt);
    if (!Number.isNaN(parsedDate.getTime())) {
      formattedExportedAt = parsedDate.toLocaleString('ru-RU');
    }
  }

  return {
    exportedAt: formattedExportedAt,
    charactersCount: snapshot.characters.length,
    characterNamesPreview: characterNames.slice(0, 6),
    extraCharactersCount: Math.max(0, characterNames.length - 6),
    questsCount: snapshot.quests.length,
    diceRollsCount: Array.isArray(snapshot.diceRolls)
      ? snapshot.diceRolls.length
      : 0,
    relationsCount: Array.isArray(snapshot.relations)
      ? snapshot.relations.length
      : 0,
    avatarsCount,
  };
});

function resetState(): void {
  selectedFileName.value = null;
  parsedSnapshot.value = null;
  localError.value = null;
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(new Error('Не удалось прочитать файл'));
    };
    reader.readAsText(file);
  });
}

function parseSnapshotJson(rawText: string): {
  snapshot: SessionSnapshot | null;
  error: string | null;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      snapshot: null,
      error: 'Файл не является корректным JSON.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      snapshot: null,
      error: 'Ожидается JSON-объект снимка сессии.',
    };
  }

  const candidate = parsed as Record<string, unknown>;
  if (candidate.version !== 1) {
    return {
      snapshot: null,
      error: 'Неподдерживаемая версия снимка сессии (ожидается version: 1).',
    };
  }

  if (!Array.isArray(candidate.characters) || !Array.isArray(candidate.quests)) {
    return {
      snapshot: null,
      error: 'В файле отсутствуют обязательные разделы characters и quests.',
    };
  }

  if (
    candidate.diceRolls !== undefined &&
    !Array.isArray(candidate.diceRolls)
  ) {
    return {
      snapshot: null,
      error: 'Поле diceRolls должно быть массивом.',
    };
  }

  if (
    candidate.relations !== undefined &&
    !Array.isArray(candidate.relations)
  ) {
    return {
      snapshot: null,
      error: 'Поле relations должно быть массивом.',
    };
  }

  return {
    snapshot: parsed as SessionSnapshot,
    error: null,
  };
}

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    resetState();
    return;
  }

  selectedFileName.value = file.name;
  parsedSnapshot.value = null;
  localError.value = null;

  try {
    const text = await readFileText(file);
    const { snapshot, error } = parseSnapshotJson(text);
    if (error || !snapshot) {
      localError.value = error ?? 'Некорректный формат файла сессии.';
      return;
    }
    parsedSnapshot.value = snapshot;
  } catch {
    localError.value = 'Не удалось прочитать выбранный файл.';
  }
}

async function handleConfirmRestore(): Promise<void> {
  if (!parsedSnapshot.value || gmStore.importingSession) {
    return;
  }

  localError.value = null;
  const { result, errorMessage } = await gmStore.importSession(
    parsedSnapshot.value,
  );

  if (result) {
    emit('restored', result);
    emit('close');
  } else if (errorMessage) {
    localError.value = errorMessage;
  }
}

function handleClose(): void {
  if (gmStore.importingSession) {
    return;
  }
  emit('close');
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="gm-restore-session-title"
    @click.self="handleClose"
  >
    <div
      class="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2
            id="gm-restore-session-title"
            class="text-lg font-bold text-slate-100"
          >
            Восстановление сессии из JSON
          </h2>
          <p class="mt-1 text-xs text-slate-400">
            Выберите ранее экспортированный JSON-файл кампании.
          </p>
        </div>

        <button
          type="button"
          class="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
          :disabled="gmStore.importingSession"
          aria-label="Закрыть окно восстановления"
          @click="handleClose"
        >
          ✕
        </button>
      </div>

      <div
        class="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200"
      >
        Внимание: восстановление полностью заменит всех текущих персонажей,
        квесты, историю бросков и аватары данными из файла. Игроки, чьи токены
        отсутствуют в снимке, потеряют доступ к текущей сессии.
      </div>

      <div class="mt-4">
        <label
          for="gm-session-json-file"
          class="block text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Файл сессии (.json)
        </label>
        <input
          id="gm-session-json-file"
          ref="fileInputRef"
          type="file"
          accept=".json,application/json"
          :disabled="gmStore.importingSession"
          class="mt-2 block w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs text-slate-200 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-100 hover:file:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          @change="handleFileChange"
        >
      </div>

      <div
        v-if="localError"
        class="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200"
        role="alert"
      >
        {{ localError }}
      </div>

      <div
        v-if="previewSummary"
        class="mt-4 rounded-xl border border-slate-700/80 bg-slate-950/80 p-3.5 text-xs text-slate-200"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-semibold text-emerald-300">
            Файл проверен: {{ selectedFileName }}
          </span>
          <span
            v-if="previewSummary.exportedAt"
            class="text-[11px] text-slate-400"
          >
            от {{ previewSummary.exportedAt }}
          </span>
        </div>

        <dl class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div class="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-center">
            <dt class="text-[11px] text-slate-400">
              Персонажи
            </dt>
            <dd class="mt-0.5 text-base font-bold text-slate-100">
              {{ previewSummary.charactersCount }}
            </dd>
          </div>
          <div class="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-center">
            <dt class="text-[11px] text-slate-400">
              Квесты
            </dt>
            <dd class="mt-0.5 text-base font-bold text-slate-100">
              {{ previewSummary.questsCount }}
            </dd>
          </div>
          <div class="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-center">
            <dt class="text-[11px] text-slate-400">
              Отношения
            </dt>
            <dd class="mt-0.5 text-base font-bold text-slate-100">
              {{ previewSummary.relationsCount }}
            </dd>
          </div>
          <div class="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-center">
            <dt class="text-[11px] text-slate-400">
              Броски
            </dt>
            <dd class="mt-0.5 text-base font-bold text-slate-100">
              {{ previewSummary.diceRollsCount }}
            </dd>
          </div>
          <div class="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-center">
            <dt class="text-[11px] text-slate-400">
              Аватары
            </dt>
            <dd class="mt-0.5 text-base font-bold text-slate-100">
              {{ previewSummary.avatarsCount }}
            </dd>
          </div>
        </dl>

        <div
          v-if="previewSummary.characterNamesPreview.length > 0"
          class="mt-3 flex flex-wrap gap-1.5"
        >
          <span
            v-for="name in previewSummary.characterNamesPreview"
            :key="name"
            class="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300"
          >
            {{ name }}
          </span>
          <span
            v-if="previewSummary.extraCharactersCount > 0"
            class="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-400"
          >
            и ещё {{ previewSummary.extraCharactersCount }}
          </span>
        </div>
      </div>

      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          class="min-h-10 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          :disabled="gmStore.importingSession"
          @click="handleClose"
        >
          Отмена
        </button>
        <button
          type="button"
          class="min-h-10 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!parsedSnapshot || gmStore.importingSession"
          @click="handleConfirmRestore"
        >
          {{
            gmStore.importingSession
              ? 'Восстановление...'
              : 'Восстановить сессию'
          }}
        </button>
      </div>
    </div>
  </div>
</template>
