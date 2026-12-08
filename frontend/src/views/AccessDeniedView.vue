<script setup lang="ts">
import { RouterLink } from 'vue-router';
</script>

<template>
  <section
    class="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 py-10 text-center"
  >
    <div
      class="w-full rounded-2xl border border-rose-500/30 bg-slate-900/90 p-6 shadow-xl shadow-black/40"
    >
      <div
        class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/10 text-rose-300"
        aria-hidden="true"
      >
        <svg
          class="h-7 w-7"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
          />
        </svg>
      </div>

      <h1 class="text-xl font-bold tracking-tight text-slate-100">
        Ссылка недействительна или доступ закрыт мастером
      </h1>
      <p class="mt-2.5 text-sm leading-relaxed text-slate-400">
        Токен персонажа мог быть перевыпущен или удалён. Запросите у
        гейммастера актуальную ссылку.
      </p>

      <RouterLink
        to="/"
        class="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
      >
        На главную
      </RouterLink>
    </div>
  </section>
</template>
