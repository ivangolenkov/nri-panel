<script setup lang="ts">
import { ref } from 'vue';
import type {
  CreateInventoryItemPayload,
  InventoryItem,
  UpdateInventoryItemPayload,
} from '../../types/api';
import { parseIntegerInput } from '../../utils/formatters';

const props = defineProps<{
  items: InventoryItem[];
  mutating: boolean;
  createItem: (
    payload: CreateInventoryItemPayload,
  ) => Promise<InventoryItem | null>;
  updateItem: (
    itemId: string,
    payload: UpdateInventoryItemPayload,
  ) => Promise<InventoryItem | null>;
  deleteItem: (itemId: string) => Promise<boolean>;
}>();

const isCreating = ref(false);
const newName = ref('');
const newQuantity = ref<string | number>('1');
const newDescription = ref('');

const editingItemId = ref<string | null>(null);
const editName = ref('');
const editQuantity = ref<string | number>('1');
const editDescription = ref('');

const validationError = ref<string | null>(null);

function openCreateForm(): void {
  editingItemId.value = null;
  validationError.value = null;
  newName.value = '';
  newQuantity.value = '1';
  newDescription.value = '';
  isCreating.value = true;
}

function cancelCreateForm(): void {
  isCreating.value = false;
  validationError.value = null;
}

async function submitCreate(): Promise<void> {
  const name = newName.value.trim();
  const quantity = parseIntegerInput(newQuantity.value);
  if (!name || quantity === null) {
    validationError.value = 'Укажите название и целое количество предмета';
    return;
  }

  validationError.value = null;
  const created = await props.createItem({
    name,
    quantity,
    description: newDescription.value,
  });

  if (created) {
    cancelCreateForm();
  }
}

function startEdit(item: InventoryItem): void {
  isCreating.value = false;
  validationError.value = null;
  editingItemId.value = item.id;
  editName.value = item.name;
  editQuantity.value = String(item.quantity);
  editDescription.value = item.description;
}

function cancelEdit(): void {
  editingItemId.value = null;
  validationError.value = null;
}

async function submitEdit(itemId: string): Promise<void> {
  const name = editName.value.trim();
  const quantity = parseIntegerInput(editQuantity.value);
  if (!name || quantity === null) {
    validationError.value = 'Укажите название и целое количество предмета';
    return;
  }

  validationError.value = null;
  const updated = await props.updateItem(itemId, {
    name,
    quantity,
    description: editDescription.value,
  });

  if (updated) {
    cancelEdit();
  }
}

async function adjustQuantity(
  item: InventoryItem,
  delta: number,
): Promise<void> {
  await props.updateItem(item.id, { quantity: item.quantity + delta });
}
</script>

<template>
  <section
    class="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg sm:p-5"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold uppercase tracking-wider text-slate-400">
        Инвентарь
      </h2>

      <button
        v-if="!isCreating"
        type="button"
        :disabled="mutating"
        class="inline-flex min-h-9 items-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
        @click="openCreateForm"
      >
        + Добавить предмет
      </button>
    </div>

    <form
      v-if="isCreating"
      class="mt-3 space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/80 p-3.5"
      @submit.prevent="submitCreate"
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
        <div>
          <label
            for="player-new-item-name"
            class="block text-xs font-medium text-slate-300"
          >
            Название предмета
          </label>
          <input
            id="player-new-item-name"
            v-model="newName"
            type="text"
            required
            placeholder="Например: Зелье лечения"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          >
        </div>

        <div>
          <label
            for="player-new-item-quantity"
            class="block text-xs font-medium text-slate-300"
          >
            Количество
          </label>
          <input
            id="player-new-item-quantity"
            v-model="newQuantity"
            type="number"
            step="1"
            class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
          >
        </div>
      </div>

      <div>
        <label
          for="player-new-item-description"
          class="block text-xs font-medium text-slate-300"
        >
          Описание предмета
        </label>
        <textarea
          id="player-new-item-description"
          v-model="newDescription"
          rows="2"
          placeholder="Свойства, вес, заметки..."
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
          Добавить предмет
        </button>
      </div>
    </form>

    <p
      v-if="items.length === 0 && !isCreating"
      class="mt-3 text-sm text-slate-500"
    >
      Инвентарь пуст
    </p>

    <ul
      v-else-if="items.length > 0"
      class="mt-3 space-y-2.5"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
      >
        <form
          v-if="editingItemId === item.id"
          class="space-y-3"
          @submit.prevent="submitEdit(item.id)"
        >
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px]">
            <div>
              <label
                :for="`player-edit-item-name-${item.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Название предмета
              </label>
              <input
                :id="`player-edit-item-name-${item.id}`"
                v-model="editName"
                type="text"
                required
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>

            <div>
              <label
                :for="`player-edit-item-qty-${item.id}`"
                class="block text-xs font-medium text-slate-300"
              >
                Количество
              </label>
              <input
                :id="`player-edit-item-qty-${item.id}`"
                v-model="editQuantity"
                type="number"
                step="1"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              >
            </div>
          </div>

          <div>
            <label
              :for="`player-edit-item-desc-${item.id}`"
              class="block text-xs font-medium text-slate-300"
            >
              Описание предмета
            </label>
            <textarea
              :id="`player-edit-item-desc-${item.id}`"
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
              Сохранить предмет
            </button>
          </div>
        </form>

        <div
          v-else
          class="flex flex-wrap items-start justify-between gap-3"
        >
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="break-words text-sm font-semibold text-slate-100">
                {{ item.name }}
              </h3>
              <span
                class="inline-flex shrink-0 items-center rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-300"
              >
                ×{{ item.quantity }}
              </span>
            </div>
            <p
              v-if="item.description.trim().length > 0"
              class="mt-1 break-words whitespace-pre-wrap text-xs leading-relaxed text-slate-300"
            >
              {{ item.description }}
            </p>
          </div>

          <div class="flex shrink-0 flex-wrap items-center gap-1.5">
            <div class="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5">
              <button
                type="button"
                :disabled="mutating"
                :aria-label="`Уменьшить количество предмета ${item.name}`"
                class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                @click="adjustQuantity(item, -1)"
              >
                -
              </button>
              <button
                type="button"
                :disabled="mutating"
                :aria-label="`Увеличить количество предмета ${item.name}`"
                class="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
                @click="adjustQuantity(item, 1)"
              >
                +
              </button>
            </div>

            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Редактировать предмет ${item.name}`"
              class="min-h-8 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 disabled:opacity-50"
              @click="startEdit(item)"
            >
              Изменить
            </button>
            <button
              type="button"
              :disabled="mutating"
              :aria-label="`Удалить предмет ${item.name}`"
              class="min-h-8 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              @click="deleteItem(item.id)"
            >
              Удалить
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
