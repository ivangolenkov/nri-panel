<script setup lang="ts">
import { ref } from 'vue';
import type {
  CreateSkillPayload,
  Skill,
  UpdateSkillPayload,
} from '../../types/api';
import {
  formatPlayerSkillLabel,
  parseIntegerInput,
} from '../../utils/formatters';

const props = defineProps<{
  skills: Skill[];
  mutating: boolean;
  createSkill: (payload: CreateSkillPayload) => Promise<Skill | null>;
  updateSkill: (
    skillId: string,
    payload: UpdateSkillPayload,
  ) => Promise<Skill | null>;
  deleteSkill: (skillId: string) => Promise<boolean>;
}>();

const expandedSkillIds = ref<Set<string>>(new Set());

const isCreating = ref(false);
const newName = ref('');
const newLevel = ref<string | number>('0');
const newDescription = ref('');

const editingSkillId = ref<string | null>(null);
const editName = ref('');
const editLevel = ref<string | number>('0');
const editDescription = ref('');

const validationError = ref<string | null>(null);

function toggleSkill(skillId: string): void {
  const next = new Set(expandedSkillIds.value);
  if (next.has(skillId)) {
    next.delete(skillId);
  } else {
    next.add(skillId);
  }
  expandedSkillIds.value = next;
}

function openCreateForm(): void {
  editingSkillId.value = null;
  validationError.value = null;
  newName.value = '';
  newLevel.value = '0';
  newDescription.value = '';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
  validationError.value = null;
}

async function submitCreate(): Promise<void> {
  const name = newName.value.trim();
  const level = parseIntegerInput(newLevel.value);
  if (!name || level === null) {
    validationError.value = 'Укажите название и целый уровень навыка';
    return;
  }

  validationError.value = null;
  const created = await props.createSkill({
    name,
    level,
    description: newDescription.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(skill: Skill): void {
  isCreating.value = false;
  validationError.value = null;
  editingSkillId.value = skill.id;
  editName.value = skill.name;
  editLevel.value = String(skill.level);
  editDescription.value = skill.description;
}

function cancelEdit(): void {
  editingSkillId.value = null;
  validationError.value = null;
}

async function submitEdit(skillId: string): Promise<void> {
  const name = editName.value.trim();
  const level = parseIntegerInput(editLevel.value);
  if (!name || level === null) {
    validationError.value = 'Укажите название и целый уровень навыка';
    return;
  }

  validationError.value = null;
  const updated = await props.updateSkill(skillId, {
    name,
    level,
    description: editDescription.value,
  });

  if (updated) {
    cancelEdit();
  }
}

async function adjustSkillLevel(skill: Skill, delta: number): Promise<void> {
  await props.updateSkill(skill.id, { level: skill.level + delta });
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Навыки
      </h2>

      <button
        v-if="!isCreating"
        type="button"
        :disabled="mutating"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
        @click="openCreateForm"
      >
        + Добавить навык
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreate"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_130px]">
        <div>
          <label
            for="player-new-skill-name"
            class="block text-xs font-medium text-slate-300"
          >
            Название навыка
          </label>
          <input
            id="player-new-skill-name"
            v-model="newName"
            type="text"
            required
            placeholder="Например: Скрытность"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-new-skill-level"
            class="block text-xs font-medium text-slate-300"
          >
            Уровень навыка
          </label>
          <input
            id="player-new-skill-level"
            v-model="newLevel"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>
      </div>

      <div>
        <label
          for="player-new-skill-description"
          class="block text-xs font-medium text-slate-300"
        >
          Описание навыка
        </label>
        <textarea
          id="player-new-skill-description"
          v-model="newDescription"
          rows="2"
          placeholder="Описание применения навыка..."
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      <p
        v-if="validationError"
        class="text-xs text-rose-300"
        role="alert"
      >
        {{ validationError }}
      </p>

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
          Создать навык
        </button>
      </div>
    </form>

    <p
      v-if="skills.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Навыки пока не добавлены
    </p>

    <ul
      v-else-if="skills.length > 0"
      class="mt-3 space-y-2"
    >
      <li
        v-for="skill in skills"
        :key="skill.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60"
      >
        <form
          v-if="editingSkillId === skill.id"
          class="space-y-3 p-3.5"
          @submit.prevent="submitEdit(skill.id)"
        >
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_130px]">
            <div>
              <label
                :for="`player-edit-skill-name-${skill.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Название навыка
              </label>
              <input
                :id="`player-edit-skill-name-${skill.id}`"
                v-model="editName"
                type="text"
                required
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>

            <div>
              <label
                :for="`player-edit-skill-level-${skill.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Уровень навыка
              </label>
              <input
                :id="`player-edit-skill-level-${skill.id}`"
                v-model="editLevel"
                type="number"
                step="1"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>
          </div>

          <div>
            <label
              :for="`player-edit-skill-desc-${skill.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Описание навыка
            </label>
            <textarea
              :id="`player-edit-skill-desc-${skill.id}`"
              v-model="editDescription"
              rows="2"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <p
            v-if="validationError"
            class="text-xs text-rose-300"
            role="alert"
          >
            {{ validationError }}
          </p>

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
              Сохранить навык
            </button>
          </div>
        </form>

        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
            <button
              v-if="skill.description.trim().length > 0"
              type="button"
              :aria-expanded="expandedSkillIds.has(skill.id)"
              class="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left transition hover:text-amber-200"
              @click="toggleSkill(skill.id)"
            >
              <span class="break-words text-sm font-medium text-slate-100">{{
                formatPlayerSkillLabel(skill.name, skill.level)
              }}</span>
              <span class="shrink-0 text-xs text-slate-400">
                {{ expandedSkillIds.has(skill.id) ? 'Скрыть' : 'Подробнее' }}
              </span>
            </button>

            <div
              v-else
              class="flex min-h-9 min-w-0 flex-1 items-center"
            >
              <span class="break-words text-sm font-medium text-slate-100">{{
                formatPlayerSkillLabel(skill.name, skill.level)
              }}</span>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-1.5">
              <div class="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5">
                <button
                  type="button"
                  :disabled="mutating"
                  :aria-label="`Уменьшить уровень навыка ${skill.name}`"
                  class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                  @click="adjustSkillLevel(skill, -1)"
                >
                  -
                </button>
                <button
                  type="button"
                  :disabled="mutating"
                  :aria-label="`Увеличить уровень навыка ${skill.name}`"
                  class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                  @click="adjustSkillLevel(skill, 1)"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                :disabled="mutating"
                :aria-label="`Редактировать навык ${skill.name}`"
                class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
                @click="startEdit(skill)"
              >
                Изменить
              </button>
              <button
                type="button"
                :disabled="mutating"
                :aria-label="`Удалить навык ${skill.name}`"
                class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                @click="deleteSkill(skill.id)"
              >
                Удалить
              </button>
            </div>
          </div>

          <p
            v-if="
              skill.description.trim().length > 0 &&
                expandedSkillIds.has(skill.id)
            "
            class="border-t border-slate-800/80 px-3.5 py-2.5 break-words text-xs leading-relaxed text-slate-300"
          >
            {{ skill.description }}
          </p>
        </template>
      </li>
    </ul>
  </section>
</template>
