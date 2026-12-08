<script setup lang="ts">
import { ref, watch } from 'vue';
import type {
  CreateQuestStepPayload,
  GmCharacter,
  GmQuest,
  GmQuestStep,
  QuestStatus,
  UpdateQuestPayload,
  UpdateQuestStepPayload,
} from '../../types/api';
import { QUEST_STATUS_LABELS } from '../../utils/formatters';
import GmQuestStepsEditor from './GmQuestStepsEditor.vue';

const QUEST_STATUS_OPTIONS: QuestStatus[] = ['ACTIVE', 'COMPLETED', 'FAILED'];

const props = defineProps<{
  quest: GmQuest;
  characters: GmCharacter[];
  mutating: boolean;
  updateQuest: (
    questId: string,
    payload: UpdateQuestPayload,
  ) => Promise<GmQuest | null>;
  deleteQuest: (questId: string) => Promise<boolean>;
  createStep: (
    questId: string,
    payload: CreateQuestStepPayload,
  ) => Promise<GmQuestStep | null>;
  updateStep: (
    questId: string,
    stepId: string,
    payload: UpdateQuestStepPayload,
  ) => Promise<GmQuestStep | null>;
  deleteStep: (questId: string, stepId: string) => Promise<boolean>;
  reorderSteps: (
    questId: string,
    stepIds: string[],
  ) => Promise<GmQuestStep[] | null>;
}>();

const titleInput = ref('');
const descriptionInput = ref('');
const isGlobalInput = ref(false);
const selectedCharacterIds = ref<string[]>([]);
const confirmingDelete = ref(false);
const savedHint = ref(false);
const validationError = ref<string | null>(null);

function syncFromQuest(quest: GmQuest): void {
  titleInput.value = quest.title;
  descriptionInput.value = quest.description;
  isGlobalInput.value = quest.isGlobal;
  selectedCharacterIds.value = [...quest.characterIds];
  validationError.value = null;
}

watch(
  () => props.quest.id,
  () => {
    confirmingDelete.value = false;
    savedHint.value = false;
  },
);

watch(
  () => [
    props.quest.id,
    props.quest.title,
    props.quest.description,
    props.quest.status,
    props.quest.isGlobal,
    props.quest.characterIds.join(','),
  ],
  () => {
    syncFromQuest(props.quest);
  },
  { immediate: true },
);

function statusSelectClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-amber-500/45 bg-slate-950 text-amber-300';
    case 'COMPLETED':
      return 'border-emerald-500/45 bg-slate-950 text-emerald-300';
    case 'FAILED':
      return 'border-rose-500/45 bg-slate-950 text-rose-300';
  }
}

async function onStatusChange(event: Event): Promise<void> {
  const target = event.target as HTMLSelectElement;
  const nextStatus = target.value as QuestStatus;
  savedHint.value = false;
  await props.updateQuest(props.quest.id, { status: nextStatus });
}

async function onToggleGlobal(event: Event): Promise<void> {
  const target = event.target as HTMLInputElement;
  const nextIsGlobal = target.checked;
  isGlobalInput.value = nextIsGlobal;
  savedHint.value = false;

  const payload: UpdateQuestPayload = nextIsGlobal
    ? { isGlobal: true }
    : { isGlobal: false, characterIds: selectedCharacterIds.value };

  await props.updateQuest(props.quest.id, payload);
}

async function onToggleCharacter(
  characterId: string,
  event: Event,
): Promise<void> {
  const target = event.target as HTMLInputElement;
  const checked = target.checked;
  const nextIds = checked
    ? Array.from(new Set([...selectedCharacterIds.value, characterId]))
    : selectedCharacterIds.value.filter((id) => id !== characterId);

  selectedCharacterIds.value = nextIds;
  savedHint.value = false;

  await props.updateQuest(props.quest.id, {
    isGlobal: false,
    characterIds: nextIds,
  });
}

async function submitDetails(): Promise<void> {
  if (props.mutating) {
    return;
  }

  const trimmedTitle = titleInput.value.trim();
  if (trimmedTitle.length === 0) {
    validationError.value = 'Заголовок квеста не может быть пустым';
    return;
  }

  validationError.value = null;
  savedHint.value = false;

  const updated = await props.updateQuest(props.quest.id, {
    title: trimmedTitle,
    description: descriptionInput.value,
  });

  if (updated) {
    savedHint.value = true;
  }
}

async function confirmDeleteQuest(): Promise<void> {
  confirmingDelete.value = false;
  await props.deleteQuest(props.quest.id);
}
</script>

<template>
  <div class="space-y-5">
    <section
      class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
    >
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="break-words text-xl font-bold tracking-tight text-slate-100">
              {{ quest.title }}
            </h3>
            <span
              v-if="savedHint"
              class="text-xs font-medium text-emerald-300"
            >
              Изменения сохранены
            </span>
          </div>
          <p class="mt-1 text-xs text-slate-400">
            <template v-if="quest.isGlobal">
              Назначен: вся партия (общий квест)
            </template>
            <template v-else-if="quest.characterIds.length > 0">
              Назначен персонажам: {{ quest.characterIds.length }}
            </template>
            <template v-else>
              Никому не назначен — выберите персонажей ниже или включите общий доступ
            </template>
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            :value="quest.status"
            :disabled="mutating"
            aria-label="Статус квеста"
            :class="[
              'min-h-10 rounded-xl border px-3 py-1.5 text-xs font-semibold focus:border-amber-400 focus:outline-none disabled:opacity-50',
              statusSelectClasses(quest.status),
            ]"
            @change="onStatusChange"
          >
            <option
              v-for="status in QUEST_STATUS_OPTIONS"
              :key="status"
              :value="status"
            >
              {{ QUEST_STATUS_LABELS[status] }}
            </option>
          </select>

          <button
            type="button"
            :disabled="mutating"
            class="min-h-10 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
            @click="confirmingDelete = true"
          >
            Удалить квест
          </button>
        </div>
      </div>

      <div
        v-if="confirmingDelete"
        class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-3"
      >
        <p class="text-xs leading-relaxed text-rose-200">
          Удалить квест «{{ quest.title }}» и все его шаги? Это действие необратимо.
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
            @click="confirmDeleteQuest"
          >
            Подтвердить удаление
          </button>
        </div>
      </div>

      <form
        class="mt-4 space-y-4 border-t border-slate-800/80 pt-4"
        @submit.prevent="submitDetails"
      >
        <div>
          <label
            for="gm-quest-title"
            class="block text-xs font-medium text-slate-300"
          >
            Заголовок квеста
          </label>
          <input
            id="gm-quest-title"
            v-model="titleInput"
            type="text"
            required
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="gm-quest-description"
            class="block text-xs font-medium text-slate-300"
          >
            Описание квеста
          </label>
          <textarea
            id="gm-quest-description"
            v-model="descriptionInput"
            rows="3"
            placeholder="Сюжетная завязка, награда или заметки для игроков..."
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
          <label
            for="gm-quest-is-global"
            class="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-200 select-none"
          >
            <input
              id="gm-quest-is-global"
              type="checkbox"
              :checked="isGlobalInput"
              :disabled="mutating"
              class="h-4 w-4 rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-400"
              @change="onToggleGlobal"
            >
            <span>Общий квест (виден всей партии)</span>
          </label>

          <p
            v-if="isGlobalInput"
            class="mt-2 text-xs text-slate-400"
          >
            Квест автоматически отображается у всех текущих и новых игроков партии.
          </p>

          <div
            v-else
            class="mt-3 border-t border-slate-800/80 pt-3"
            role="group"
            aria-label="Назначенные персонажи"
          >
            <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Получатели квеста
            </p>

            <p
              v-if="characters.length === 0"
              class="mt-2 text-xs text-slate-500"
            >
              В партии пока нет персонажей. Создайте их на вкладке «Персонажи» или включите общий доступ.
            </p>

            <div
              v-else
              class="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              <label
                v-for="char in characters"
                :key="char.id"
                :for="`quest-assign-${quest.id}-${char.id}`"
                :class="[
                  'flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition select-none',
                  selectedCharacterIds.includes(char.id)
                    ? 'border-amber-500/50 bg-amber-500/10 text-slate-100'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700',
                ]"
              >
                <span class="flex min-w-0 items-center gap-2">
                  <input
                    :id="`quest-assign-${quest.id}-${char.id}`"
                    type="checkbox"
                    :checked="selectedCharacterIds.includes(char.id)"
                    :disabled="mutating"
                    class="h-4 w-4 rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-amber-400"
                    @change="onToggleCharacter(char.id, $event)"
                  >
                  <span class="truncate font-medium">{{ char.name }}</span>
                </span>
                <span class="shrink-0 text-[11px] text-slate-400">
                  Ур. {{ char.level }}
                </span>
              </label>
            </div>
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
            Статус квеста и статусы его шагов изменяются независимо друг от друга.
          </span>
          <button
            type="submit"
            :disabled="mutating || titleInput.trim().length === 0"
            class="min-h-10 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Сохранить квест
          </button>
        </div>
      </form>
    </section>

    <GmQuestStepsEditor
      :key="`steps-${quest.id}`"
      :quest-id="quest.id"
      :steps="quest.steps"
      :mutating="mutating"
      :create-step="(payload) => createStep(quest.id, payload)"
      :update-step="(stepId, payload) => updateStep(quest.id, stepId, payload)"
      :delete-step="(stepId) => deleteStep(quest.id, stepId)"
      :reorder-steps="(stepIds) => reorderSteps(quest.id, stepIds)"
    />
  </div>
</template>
