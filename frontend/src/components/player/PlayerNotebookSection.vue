<script setup lang="ts">
import { ref } from 'vue';
import type {
  CreatePlayerNotePayload,
  PlayerNote,
  UpdatePlayerNotePayload,
} from '../../types/api';

const props = defineProps<{
  notes: PlayerNote[];
  submitting: boolean;
  createNote: (payload: CreatePlayerNotePayload) => Promise<PlayerNote | null>;
  updateNote: (
    noteId: string,
    payload: UpdatePlayerNotePayload,
  ) => Promise<PlayerNote | null>;
  deleteNote: (noteId: string) => Promise<boolean>;
}>();

const isCreating = ref(false);
const newTitle = ref('');
const newContent = ref('');

const editingNoteId = ref<string | null>(null);
const editTitle = ref('');
const editContent = ref('');

const deletingNoteId = ref<string | null>(null);

function openCreateForm(): void {
  editingNoteId.value = null;
  deletingNoteId.value = null;
  newTitle.value = '';
  newContent.value = '';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
  newTitle.value = '';
  newContent.value = '';
}

async function submitCreate(): Promise<void> {
  const title = newTitle.value.trim();
  if (!title || props.submitting) {
    return;
  }

  const created = await props.createNote({
    title,
    content: newContent.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(note: PlayerNote): void {
  isCreating.value = false;
  deletingNoteId.value = null;
  editingNoteId.value = note.id;
  editTitle.value = note.title;
  editContent.value = note.content;
}

function cancelEdit(): void {
  editingNoteId.value = null;
  editTitle.value = '';
  editContent.value = '';
}

async function submitEdit(noteId: string): Promise<void> {
  const title = editTitle.value.trim();
  if (!title || props.submitting) {
    return;
  }

  const updated = await props.updateNote(noteId, {
    title,
    content: editContent.value,
  });

  if (updated) {
    cancelEdit();
  }
}

function requestDelete(noteId: string): void {
  editingNoteId.value = null;
  deletingNoteId.value = noteId;
}

function cancelDelete(): void {
  deletingNoteId.value = null;
}

async function confirmDelete(noteId: string): Promise<void> {
  if (props.submitting) {
    return;
  }

  const deleted = await props.deleteNote(noteId);
  if (deleted) {
    deletingNoteId.value = null;
  }
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Мой блокнот
      </h2>

      <button
        v-if="!isCreating"
        type="button"
        class="inline-flex min-h-10 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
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
      <div>
        <label
          for="new-player-note-title"
          class="block text-xs font-medium text-slate-300"
        >
          Заголовок
        </label>
        <input
          id="new-player-note-title"
          v-model="newTitle"
          type="text"
          required
          placeholder="Например: Долг трактирщику"
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        >
      </div>

      <div>
        <label
          for="new-player-note-content"
          class="block text-xs font-medium text-slate-300"
        >
          Текст заметки
        </label>
        <textarea
          id="new-player-note-content"
          v-model="newContent"
          rows="3"
          placeholder="Детали, имена, подсказки..."
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          :disabled="submitting"
          class="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
          @click="cancelCreateForm"
        >
          Отмена
        </button>
        <button
          type="submit"
          :disabled="submitting || newTitle.trim().length === 0"
          class="min-h-10 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {{ submitting ? 'Сохранение...' : 'Создать заметку' }}
        </button>
      </div>
    </form>

    <p
      v-if="notes.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Личных заметок пока нет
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
          <div>
            <label
              :for="`edit-note-title-${note.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Заголовок
            </label>
            <input
              :id="`edit-note-title-${note.id}`"
              v-model="editTitle"
              type="text"
              required
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <div>
            <label
              :for="`edit-note-content-${note.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Текст заметки
            </label>
            <textarea
              :id="`edit-note-content-${note.id}`"
              v-model="editContent"
              rows="3"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              :disabled="submitting"
              class="min-h-10 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
              @click="cancelEdit"
            >
              Отмена
            </button>
            <button
              type="submit"
              :disabled="submitting || editTitle.trim().length === 0"
              class="min-h-10 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {{ submitting ? 'Сохранение...' : 'Сохранить' }}
            </button>
          </div>
        </form>

        <template v-else>
          <div class="flex flex-wrap items-start justify-between gap-2">
            <h3 class="break-words text-sm font-semibold text-slate-100">
              {{ note.title }}
            </h3>

            <div class="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                class="min-h-9 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700"
                @click="startEdit(note)"
              >
                Редактировать
              </button>
              <button
                type="button"
                class="min-h-9 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                @click="requestDelete(note.id)"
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

          <div
            v-if="deletingNoteId === note.id"
            class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2"
          >
            <span class="text-xs font-medium text-rose-200">
              Удалить эту заметку?
            </span>
            <div class="flex items-center gap-2">
              <button
                type="button"
                :disabled="submitting"
                class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
                @click="cancelDelete"
              >
                Отмена
              </button>
              <button
                type="button"
                :disabled="submitting"
                class="min-h-9 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                @click="confirmDelete(note.id)"
              >
                Подтвердить удаление
              </button>
            </div>
          </div>
        </template>
      </li>
    </ul>
  </section>
</template>
