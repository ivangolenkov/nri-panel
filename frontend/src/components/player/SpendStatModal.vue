<script setup lang="ts">
const props = defineProps<{
  open: boolean;
  statLabel: string;
  currentValue: number;
  loading: boolean;
}>();

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

function handleBackdropClick(): void {
  if (!props.loading) {
    emit('cancel');
  }
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-labelledby="spend-stat-modal-title"
    @click.self="handleBackdropClick"
    @keydown.escape="handleBackdropClick"
  >
    <div
      class="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
    >
      <h3
        id="spend-stat-modal-title"
        class="text-lg font-bold text-slate-100"
      >
        Повышение характеристики
      </h3>

      <p class="mt-2.5 text-sm leading-relaxed text-slate-300">
        Повысить характеристику "{{ statLabel }}" ({{ currentValue }} →
        {{ currentValue + 1 }}) за 1 очко?
      </p>

      <div class="mt-5 flex items-center justify-end gap-2.5">
        <button
          type="button"
          :disabled="loading"
          class="min-h-11 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('cancel')"
        >
          Отмена
        </button>

        <button
          type="button"
          :disabled="loading"
          class="min-h-11 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
          @click="emit('confirm')"
        >
          {{ loading ? 'Сохранение...' : 'Подтвердить' }}
        </button>
      </div>
    </div>
  </div>
</template>
