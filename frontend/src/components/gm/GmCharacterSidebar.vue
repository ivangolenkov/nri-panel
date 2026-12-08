<script setup lang="ts">
import { ref } from 'vue';
import type { CreateCharacterPayload, GmCharacter } from '../../types/api';
import { getCharacterInitials } from '../../utils/formatters';

const props = defineProps<{
  characters: GmCharacter[];
  selectedCharacterId: string | null;
  mutating: boolean;
  createCharacter: (
    payload: CreateCharacterPayload,
  ) => Promise<GmCharacter | null>;
}>();

const emit = defineEmits<{
  select: [characterId: string];
}>();

const isCreating = ref(false);
const newName = ref('');

function toggleCreateForm(): void {
  isCreating.value = !isCreating.value;
  if (!isCreating.value) {
    newName.value = '';
  }
}

async function submitCreate(): Promise<void> {
  const name = newName.value.trim();
  if (!name || props.mutating) {
    return;
  }

  const created = await props.createCharacter({ name });
  if (created) {
    newName.value = '';
    isCreating.value = false;
  }
}
</script>

<template>
  <aside
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg"
    aria-label="Список персонажей партии"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Персонажи
        </h2>
        <span
          class="inline-flex min-w-6 items-center justify-center rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300"
        >
          {{ characters.length }}
        </span>
      </div>

      <button
        type="button"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
        @click="toggleCreateForm"
      >
        {{ isCreating ? 'Закрыть' : '+ Новый персонаж' }}
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-2.5 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3"
      @submit.prevent="submitCreate"
    >
      <div>
        <label
          for="sidebar-new-character-name"
          class="block text-xs font-medium text-slate-300"
        >
          Имя нового персонажа
        </label>
        <input
          id="sidebar-new-character-name"
          v-model="newName"
          type="text"
          required
          placeholder="Например: Торин Дубощит"
          class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        >
      </div>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          :disabled="mutating"
          class="min-h-9 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
          @click="toggleCreateForm"
        >
          Отмена
        </button>
        <button
          type="submit"
          :disabled="mutating || newName.trim().length === 0"
          class="min-h-9 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Создать
        </button>
      </div>
    </form>

    <p
      v-if="characters.length === 0"
      class="mt-4 text-sm text-slate-500"
    >
      Персонажей пока нет
    </p>

    <ul
      v-else
      class="mt-3 space-y-2"
    >
      <li
        v-for="char in characters"
        :key="char.id"
      >
        <button
          type="button"
          :aria-current="char.id === selectedCharacterId ? 'true' : undefined"
          :class="[
            'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
            char.id === selectedCharacterId
              ? 'border-amber-500/60 bg-amber-500/10 text-slate-100 shadow-sm'
              : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70',
          ]"
          @click="emit('select', char.id)"
        >
          <img
            v-if="char.avatarUrl"
            :src="char.avatarUrl"
            :alt="char.name"
            class="h-10 w-10 shrink-0 rounded-xl border border-slate-700 object-cover"
          >
          <div
            v-else
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-slate-800 text-xs font-bold text-amber-300"
            aria-hidden="true"
          >
            {{ getCharacterInitials(char.name) }}
          </div>

          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold">
              {{ char.name }}
            </p>
            <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span>Ур. {{ char.level }}</span>
              <span
                v-if="char.unspentStatPoints > 0"
                class="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
              >
                +{{ char.unspentStatPoints }} очк.
              </span>
            </div>
          </div>
        </button>
      </li>
    </ul>
  </aside>
</template>
