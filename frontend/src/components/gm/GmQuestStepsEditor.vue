<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
  CreateQuestStepPayload,
  GmQuestStep,
  QuestStatus,
  UpdateQuestStepPayload,
} from '../../types/api';
import { QUEST_STEP_STATUS_LABELS } from '../../utils/formatters';

const STEP_STATUS_OPTIONS: QuestStatus[] = ['ACTIVE', 'COMPLETED', 'FAILED'];

const props = defineProps<{
  questId: string;
  steps: GmQuestStep[];
  mutating: boolean;
  createStep: (payload: CreateQuestStepPayload) => Promise<GmQuestStep | null>;
  updateStep: (
    stepId: string,
    payload: UpdateQuestStepPayload,
  ) => Promise<GmQuestStep | null>;
  deleteStep: (stepId: string) => Promise<boolean>;
  reorderSteps: (stepIds: string[]) => Promise<GmQuestStep[] | null>;
}>();

const newTitle = ref('');
const newHidden = ref(false);

const editingStepId = ref<string | null>(null);
const editTitle = ref('');

const sortedSteps = computed(() =>
  [...props.steps].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
  ),
);

function stepStatusSelectClasses(status: QuestStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-amber-500/40 bg-slate-900 text-amber-300';
    case 'COMPLETED':
      return 'border-emerald-500/40 bg-slate-900 text-emerald-300';
    case 'FAILED':
      return 'border-rose-500/40 bg-slate-900 text-rose-300';
  }
}

async function submitCreateStep(): Promise<void> {
  const title = newTitle.value.trim();
  if (!title || props.mutating) {
    return;
  }

  const created = await props.createStep({
    title,
    isHidden: newHidden.value,
  });

  if (created) {
    newTitle.value = '';
    newHidden.value = false;
  }
}

function startEdit(step: GmQuestStep): void {
  editingStepId.value = step.id;
  editTitle.value = step.title;
}

function cancelEdit(): void {
  editingStepId.value = null;
  editTitle.value = '';
}

async function submitEdit(stepId: string): Promise<void> {
  const title = editTitle.value.trim();
  if (!title || props.mutating) {
    return;
  }

  const updated = await props.updateStep(stepId, { title });
  if (updated) {
    cancelEdit();
  }
}

async function onStatusChange(stepId: string, event: Event): Promise<void> {
  const target = event.target as HTMLSelectElement;
  const nextStatus = target.value as QuestStatus;
  await props.updateStep(stepId, { status: nextStatus });
}

async function onToggleHidden(step: GmQuestStep): Promise<void> {
  await props.updateStep(step.id, { isHidden: !step.isHidden });
}

async function moveStep(index: number, direction: -1 | 1): Promise<void> {
  const targetIndex = index + direction;
  if (
    props.mutating ||
    targetIndex < 0 ||
    targetIndex >= sortedSteps.value.length
  ) {
    return;
  }

  const ids = sortedSteps.value.map((step) => step.id);
  const currentId = ids[index];
  const swapId = ids[targetIndex];
  if (!currentId || !swapId) {
    return;
  }

  ids[index] = swapId;
  ids[targetIndex] = currentId;
  await props.reorderSteps(ids);
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
    aria-label="Шаги квеста"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h4 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Ступенчатые шаги
        </h4>
        <span
          class="inline-flex min-w-6 items-center justify-center rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300"
        >
          {{ sortedSteps.length }}
        </span>
      </div>
      <span class="text-xs text-slate-500">
        Скрытые шаги видны только мастеру
      </span>
    </div>

    <form
      class="mt-3 flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 sm:flex-row sm:items-end"
      @submit.prevent="submitCreateStep"
    >
      <div class="min-w-0 flex-1">
        <label
          :for="`new-step-title-${questId}`"
          class="block text-xs font-medium text-slate-300"
        >
          Название нового шага
        </label>
        <input
          :id="`new-step-title-${questId}`"
          v-model="newTitle"
          type="text"
          required
          placeholder="Например: Допросить стражника у ворот"
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        >
      </div>

      <label
        :for="`new-step-hidden-${questId}`"
        class="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-300 select-none"
      >
        <input
          :id="`new-step-hidden-${questId}`"
          v-model="newHidden"
          type="checkbox"
          class="h-4 w-4 rounded border-slate-600 bg-slate-950 text-purple-500 focus:ring-amber-400"
        >
        <span>Добавить скрытым</span>
      </label>

      <button
        type="submit"
        :disabled="mutating || newTitle.trim().length === 0"
        class="min-h-10 shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Добавить шаг
      </button>
    </form>

    <p
      v-if="sortedSteps.length === 0"
      class="mt-4 text-sm text-slate-500"
    >
      Шагов пока нет. Добавьте первый этап квеста.
    </p>

    <ul
      v-else
      class="mt-4 space-y-2.5"
    >
      <li
        v-for="(step, index) in sortedSteps"
        :key="step.id"
        :data-step-id="step.id"
        :data-step-hidden="step.isHidden ? 'true' : 'false'"
        :class="[
          'rounded-xl border p-3.5 transition',
          step.isHidden
            ? 'border-dashed border-purple-500/60 bg-purple-950/20'
            : 'border-slate-800 bg-slate-950/60',
        ]"
      >
        <form
          v-if="editingStepId === step.id"
          class="flex flex-col gap-2.5 sm:flex-row sm:items-end"
          @submit.prevent="submitEdit(step.id)"
        >
          <div class="min-w-0 flex-1">
            <label
              :for="`edit-step-title-${step.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Название шага
            </label>
            <input
              :id="`edit-step-title-${step.id}`"
              v-model="editTitle"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div class="flex items-center gap-2">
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
              :disabled="mutating || editTitle.trim().length === 0"
              class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Сохранить
            </button>
          </div>
        </form>

        <div
          v-else
          class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <div class="flex min-w-0 flex-1 items-start gap-2.5">
            <span
              class="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-slate-900 px-1.5 text-xs font-semibold tabular-nums text-slate-300"
            >
              {{ index + 1 }}
            </span>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <p
                  :class="[
                    'break-words text-sm font-medium',
                    step.status === 'COMPLETED'
                      ? 'text-slate-400 line-through'
                      : step.status === 'FAILED'
                        ? 'text-rose-200'
                        : 'text-slate-100',
                  ]"
                >
                  {{ step.title }}
                </p>

                <span
                  v-if="step.isHidden"
                  class="inline-flex items-center gap-1 rounded-full border border-purple-500/45 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-200"
                >
                  <svg
                    class="h-3 w-3"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      fill-rule="evenodd"
                      d="M3.28 2.22a.75.75 0 0 0-1.06 1.06l14.5 14.5a.75.75 0 1 0 1.06-1.06l-1.745-1.745a10.029 10.029 0 0 0 3.3-4.38 1.651 1.651 0 0 0 0-1.185A10.004 10.004 0 0 0 9.999 3a9.956 9.956 0 0 0-4.744 1.194L3.28 2.22ZM7.752 6.69l1.092 1.092a2.5 2.5 0 0 1 3.374 3.373l1.091 1.092a4 4 0 0 0-5.557-5.557Z"
                      clip-rule="evenodd"
                    />
                    <path
                      d="M10.748 13.93l2.523 2.523a9.987 9.987 0 0 1-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 0 1 0-1.186A10.007 10.007 0 0 1 2.839 6.02L6.07 9.252a4 4 0 0 0 4.678 4.678Z"
                    />
                  </svg>
                  Скрыт от игроков
                </span>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select
              :value="step.status"
              :disabled="mutating"
              :aria-label="`Статус шага ${step.title}`"
              :class="[
                'min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium focus:border-amber-400 focus:outline-none disabled:opacity-50',
                stepStatusSelectClasses(step.status),
              ]"
              @change="onStatusChange(step.id, $event)"
            >
              <option
                v-for="status in STEP_STATUS_OPTIONS"
                :key="status"
                :value="status"
              >
                {{ QUEST_STEP_STATUS_LABELS[status] }}
              </option>
            </select>

            <label
              class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 select-none"
            >
              <input
                type="checkbox"
                :checked="step.isHidden"
                :disabled="mutating"
                :aria-label="`Скрыт от игроков: ${step.title}`"
                class="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-purple-500 focus:ring-amber-400"
                @change="onToggleHidden(step)"
              >
              <span>Скрывать от игроков</span>
            </label>

            <div
              class="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5"
            >
              <button
                type="button"
                :disabled="mutating || index === 0"
                :aria-label="`Переместить шаг ${step.title} вверх`"
                title="Переместить вверх"
                class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                @click="moveStep(index, -1)"
              >
                ↑
              </button>
              <button
                type="button"
                :disabled="mutating || index === sortedSteps.length - 1"
                :aria-label="`Переместить шаг ${step.title} вниз`"
                title="Переместить вниз"
                class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35"
                @click="moveStep(index, 1)"
              >
                ↓
              </button>
            </div>

            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Редактировать шаг ${step.title}`"
              class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
              @click="startEdit(step)"
            >
              Редактировать
            </button>

            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Удалить шаг ${step.title}`"
              class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              @click="deleteStep(step.id)"
            >
              Удалить
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
