<script setup lang="ts">
import { ref } from 'vue';
import type {
  CharacterNote,
  CreateCharacterNotePayload,
  UpdateCharacterNotePayload,
  Visibility,
} from '../../types/api';
import {
  GM_VISIBILITY_LABELS,
  visibilityBadgeClasses,
} from '../../utils/formatters';

const VISIBILITY_OPTIONS: Visibility[] = [
  'GM_ONLY',
  'OWNER_AND_GM',
  'OTHERS_AND_GM',
  'ALL',
];

const props = defineProps<{
  notes: CharacterNote[];
  mutating: boolean;
  createNote: (
    payload: CreateCharacterNotePayload,
  ) => Promise<CharacterNote | null>;
  updateNote: (
    noteId: string,
    payload: UpdateCharacterNotePayload,
  ) => Promise<CharacterNote | null>;
  updateVisibility: (
    noteId: string,
    visibility: Visibility,
  ) => Promise<CharacterNote | null>;
  deleteNote: (noteId: string) => Promise<boolean>;
}>();

const isCreating = ref(false);
const newTitle = ref('');
const newContent = ref('');
const newVisibility = ref<Visibility>('GM_ONLY');

const editingNoteId = ref<string | null>(null);
const editTitle = ref('');
const editContent = ref('');
const editVisibility = ref<Visibility>('GM_ONLY');

function openCreateForm(): void {
  editingNoteId.value = null;
  newTitle.value = '';
  newContent.value = '';
  newVisibility.value = 'GM_ONLY';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
}

async function submitCreate(): Promise<void> {
  const title = newTitle.value.trim();
  if (!title || props.mutating) {
    return;
  }

  const created = await props.createNote({
    title,
    content: newContent.value,
    visibility: newVisibility.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(note: CharacterNote): void {
  isCreating.value = false;
  editingNoteId.value = note.id;
  editTitle.value = note.title;
  editContent.value = note.content;
  editVisibility.value = note.visibility;
}

function cancelEdit(): void {
  editingNoteId.value = null;
}

async function submitEdit(noteId: string): Promise<void> {
  const title = editTitle.value.trim();
  if (!title || props.mutating) {
    return;
  }

  const updated = await props.updateNote(noteId, {
    title,
    content: editContent.value,
    visibility: editVisibility.value,
  });

  if (updated) {
    cancelEdit();
  }
}

async function onVisibilityChange(
  noteId: string,
  event: Event,
): Promise<void> {
  const target = event.target as HTMLSelectElement;
  const nextVisibility = target.value as Visibility;
  await props.updateVisibility(noteId, nextVisibility);
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <h3 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Заметки мастера
      </h3>
      <button
        v-if="!isCreating"
        type="button"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
        @click="openCreateForm"
      >
        + Новая заметка
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreate"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_240px]">
        <div>
          <label
            for="new-gm-note-title"
            class="block text-xs font-medium text-slate-300"
          >
            Заголовок заметки
          </label>
          <input
            id="new-gm-note-title"
            v-model="newTitle"
            type="text"
            required
            placeholder="Например: Проклятое кольцо"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="new-gm-note-visibility"
            class="block text-xs font-medium text-slate-300"
          >
            Видимость
          </label>
          <select
            id="new-gm-note-visibility"
            v-model="newVisibility"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
            <option
              v-for="vis in VISIBILITY_OPTIONS"
              :key="vis"
              :value="vis"
            >
              {{ GM_VISIBILITY_LABELS[vis] }}
            </option>
          </select>
        </div>
      </div>

      <div>
        <label
          for="new-gm-note-content"
          class="block text-xs font-medium text-slate-300"
        >
          Текст заметки
        </label>
        <textarea
          id="new-gm-note-content"
          v-model="newContent"
          rows="3"
          placeholder="Секретные детали или видимый статус..."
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
          :disabled="mutating || newTitle.trim().length === 0"
          class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Создать заметку
        </button>
      </div>
    </form>

    <p
      v-if="notes.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Мастерских заметок пока нет
    </p>

    <ul
      v-else-if="notes.length > 0"
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="note in notes"
        :key="note.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <form
          v-if="editingNoteId === note.id"
          class="space-y-3"
          @submit.prevent="submitEdit(note.id)"
        >
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_240px]">
            <div>
              <label
                :for="`edit-gm-note-title-${note.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Заголовок заметки
              </label>
              <input
                :id="`edit-gm-note-title-${note.id}`"
                v-model="editTitle"
                type="text"
                required
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>

            <div>
              <label
                :for="`edit-gm-note-vis-${note.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Видимость
              </label>
              <select
                :id="`edit-gm-note-vis-${note.id}`"
                v-model="editVisibility"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
                <option
                  v-for="vis in VISIBILITY_OPTIONS"
                  :key="vis"
                  :value="vis"
                >
                  {{ GM_VISIBILITY_LABELS[vis] }}
                </option>
              </select>
            </div>
          </div>

          <div>
            <label
              :for="`edit-gm-note-content-${note.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Текст заметки
            </label>
            <textarea
              :id="`edit-gm-note-content-${note.id}`"
              v-model="editContent"
              rows="3"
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
              :disabled="mutating || editTitle.trim().length === 0"
              class="min-h-9 rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Сохранить
            </button>
          </div>
        </form>

        <template v-else>
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="break-words text-sm font-semibold text-slate-100">
                  {{ note.title }}
                </h4>
                <span
                  :class="[
                    'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                    visibilityBadgeClasses(note.visibility),
                  ]"
                >
                  {{ GM_VISIBILITY_LABELS[note.visibility] }}
                </span>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <select
                :value="note.visibility"
                :disabled="mutating"
                :aria-label="`Видимость заметки ${note.title}`"
                class="min-h-8 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 focus:border-amber-400 focus:outline-none disabled:opacity-50"
                @change="onVisibilityChange(note.id, $event)"
              >
                <option
                  v-for="vis in VISIBILITY_OPTIONS"
                  :key="vis"
                  :value="vis"
                >
                  {{ GM_VISIBILITY_LABELS[vis] }}
                </option>
              </select>

              <button
                type="button"
                :disabled="mutating"
                class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
                @click="startEdit(note)"
              >
                Редактировать
              </button>
              <button
                type="button"
                :disabled="mutating"
                :aria-label="`Удалить заметку ${note.title}`"
                class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                @click="deleteNote(note.id)"
              >
                Удалить
              </button>
            </div>
          </div>

          <p
            v-if="note.content.trim().length > 0"
            class="mt-2 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
          >
            {{ note.content }}
          </p>
        </template>
      </li>
    </ul>
  </section>
</template>
