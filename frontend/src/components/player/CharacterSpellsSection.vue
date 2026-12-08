<script setup lang="ts">
import { ref } from 'vue';
import type {
  CreateSpellPayload,
  Spell,
  UpdateSpellPayload,
} from '../../types/api';

const props = defineProps<{
  spells: Spell[];
  mutating: boolean;
  createSpell: (payload: CreateSpellPayload) => Promise<Spell | null>;
  updateSpell: (
    spellId: string,
    payload: UpdateSpellPayload,
  ) => Promise<Spell | null>;
  deleteSpell: (spellId: string) => Promise<boolean>;
}>();

const isCreating = ref(false);
const newName = ref('');
const newDescription = ref('');

const editingSpellId = ref<string | null>(null);
const editName = ref('');
const editDescription = ref('');

function openCreateForm(): void {
  editingSpellId.value = null;
  newName.value = '';
  newDescription.value = '';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
  newName.value = '';
  newDescription.value = '';
}

async function submitCreate(): Promise<void> {
  const name = newName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const created = await props.createSpell({
    name,
    description: newDescription.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(spell: Spell): void {
  isCreating.value = false;
  editingSpellId.value = spell.id;
  editName.value = spell.name;
  editDescription.value = spell.description;
}

function cancelEdit(): void {
  editingSpellId.value = null;
  editName.value = '';
  editDescription.value = '';
}

async function submitEdit(spellId: string): Promise<void> {
  const name = editName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const updated = await props.updateSpell(spellId, {
    name,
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
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Известные заклинания
      </h2>

      <button
        v-if="!isCreating"
        type="button"
        :disabled="mutating"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
        @click="openCreateForm"
      >
        + Добавить заклинание
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreate"
    >
      <div>
        <label
          for="player-new-spell-name"
          class="block text-xs font-medium text-slate-300"
        >
          Название заклинания
        </label>
        <input
          id="player-new-spell-name"
          v-model="newName"
          type="text"
          required
          placeholder="Например: Огненный шар"
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        >
      </div>

      <div>
        <label
          for="player-new-spell-description"
          class="block text-xs font-medium text-slate-300"
        >
          Описание заклинания
        </label>
        <textarea
          id="player-new-spell-description"
          v-model="newDescription"
          rows="2"
          placeholder="Эффект и условия применения..."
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
          Создать заклинание
        </button>
      </div>
    </form>

    <p
      v-if="spells.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Заклинания пока не изучены
    </p>

    <ul
      v-else-if="spells.length > 0"
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="spell in spells"
        :key="spell.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <form
          v-if="editingSpellId === spell.id"
          class="space-y-3"
          @submit.prevent="submitEdit(spell.id)"
        >
          <div>
            <label
              :for="`player-edit-spell-name-${spell.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Название заклинания
            </label>
            <input
              :id="`player-edit-spell-name-${spell.id}`"
              v-model="editName"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              :for="`player-edit-spell-desc-${spell.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Описание заклинания
            </label>
            <textarea
              :id="`player-edit-spell-desc-${spell.id}`"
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
              Сохранить заклинание
            </button>
          </div>
        </form>

        <div
          v-else
          class="flex flex-wrap items-start justify-between gap-3"
        >
          <div class="min-w-0 flex-1">
            <h3 class="break-words text-sm font-semibold text-violet-300">
              {{ spell.name }}
            </h3>
            <p
              v-if="spell.description.trim().length > 0"
              class="mt-1 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
            >
              {{ spell.description }}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Редактировать заклинание ${spell.name}`"
              class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
              @click="startEdit(spell)"
            >
              Изменить
            </button>
            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Удалить заклинание ${spell.name}`"
              class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              @click="deleteSpell(spell.id)"
            >
              Удалить
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
