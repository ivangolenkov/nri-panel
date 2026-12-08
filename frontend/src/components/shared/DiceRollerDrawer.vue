<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRollsStore } from '../../stores/rolls';
import type { DiceRoll, RollKind, UserRole } from '../../types/api';
import { formatDateTime, parseIntegerInput } from '../../utils/formatters';

const DND_PRESETS = [4, 6, 8, 10, 12, 20, 100] as const;

const props = defineProps<{
  token: string;
  role: UserRole;
}>();

const rollsStore = useRollsStore();

const mode = ref<RollKind>('DICE');
const isPrivate = ref(false);
const sidesInput = ref<string | number>('20');
const countInput = ref<string | number>('1');
const modifierInput = ref<string | number>('0');
const minInput = ref<string | number>('1');
const maxInput = ref<string | number>('100');
const labelInput = ref('');
const validationError = ref<string | null>(null);

const selectedSides = computed(() => parseIntegerInput(sidesInput.value));

const privateDescription = computed(() =>
  props.role === 'GM' ? 'Только ГМ' : 'Только вам и ГМ',
);

const actionButtonText = computed(() => {
  const privacySuffix = isPrivate.value ? ' (в закрытую)' : '';
  if (mode.value === 'DICE') {
    const sides = parseIntegerInput(sidesInput.value);
    const count = parseIntegerInput(countInput.value);
    const mod = parseIntegerInput(modifierInput.value) ?? 0;
    if (sides !== null && count !== null && sides >= 2 && count >= 1) {
      const base = count === 1 ? `d${sides}` : `${count}d${sides}`;
      const modText =
        mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${Math.abs(mod)}` : '';
      return `Бросить ${base}${modText}${privacySuffix}`;
    }
    return `Бросить кубик${privacySuffix}`;
  }

  const min = parseIntegerInput(minInput.value);
  const max = parseIntegerInput(maxInput.value);
  if (min !== null && max !== null) {
    return `Сгенерировать (${min}..${max})${privacySuffix}`;
  }
  return `Сгенерировать число${privacySuffix}`;
});

function selectPreset(sides: number): void {
  sidesInput.value = String(sides);
  validationError.value = null;
}

function openDrawer(): void {
  validationError.value = null;
  void rollsStore.openDrawer(props.token);
}

function closeDrawer(): void {
  rollsStore.closeDrawer();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && rollsStore.drawerOpen) {
    closeDrawer();
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
});

async function submitRoll(): Promise<void> {
  if (rollsStore.submitting) {
    return;
  }

  validationError.value = null;
  const trimmedLabel = labelInput.value.trim();

  if (mode.value === 'DICE') {
    const sides = parseIntegerInput(sidesInput.value);
    const count = parseIntegerInput(countInput.value);
    const modifier = parseIntegerInput(modifierInput.value);

    if (sides === null || sides < 2 || sides > 1000) {
      validationError.value = 'Количество граней должно быть целым числом от 2 до 1000';
      return;
    }
    if (count === null || count < 1 || count > 100) {
      validationError.value = 'Количество кубиков должно быть целым числом от 1 до 100';
      return;
    }
    if (modifier === null || modifier < -10000 || modifier > 10000) {
      validationError.value = 'Модификатор должен быть целым числом от -10000 до 10000';
      return;
    }

    await rollsStore.createRoll(props.token, {
      kind: 'DICE',
      sides,
      count,
      modifier,
      isPrivate: isPrivate.value,
      ...(trimmedLabel.length > 0 ? { label: trimmedLabel } : {}),
    });
    return;
  }

  const min = parseIntegerInput(minInput.value);
  const max = parseIntegerInput(maxInput.value);

  if (
    min === null ||
    max === null ||
    min < -1_000_000 ||
    max > 1_000_000 ||
    min > 1_000_000 ||
    max < -1_000_000
  ) {
    validationError.value = 'Границы диапазона должны быть целыми числами от -1 000 000 до 1 000 000';
    return;
  }
  if (min > max) {
    validationError.value = 'Значение «От» не может быть больше значения «До»';
    return;
  }

  await rollsStore.createRoll(props.token, {
    kind: 'RANGE',
    min,
    max,
    isPrivate: isPrivate.value,
    ...(trimmedLabel.length > 0 ? { label: trimmedLabel } : {}),
  });
}

function isSingleD20Crit(roll: DiceRoll): boolean {
  return (
    roll.kind === 'DICE' &&
    roll.results.length === 1 &&
    /^d20(\s|$)/.test(roll.formula) &&
    roll.results[0] === 20
  );
}

function isSingleD20Fumble(roll: DiceRoll): boolean {
  return (
    roll.kind === 'DICE' &&
    roll.results.length === 1 &&
    /^d20(\s|$)/.test(roll.formula) &&
    roll.results[0] === 1
  );
}

function formatRollBreakdown(roll: DiceRoll): string | null {
  if (roll.kind !== 'DICE') {
    return null;
  }
  if (roll.results.length <= 1 && roll.modifier === 0) {
    return null;
  }
  const diceText = `[${roll.results.join(', ')}]`;
  if (roll.modifier > 0) {
    return `${diceText} + ${roll.modifier}`;
  }
  if (roll.modifier < 0) {
    return `${diceText} - ${Math.abs(roll.modifier)}`;
  }
  return diceText;
}

function rollPrivacyLabel(roll: DiceRoll): string {
  if (!roll.isPrivate) {
    return 'Открытый';
  }
  return roll.rollerRole === 'GM'
    ? 'Закрытый · только ГМ'
    : 'Закрытый · игрок и ГМ';
}

async function handleClearHistory(): Promise<void> {
  await rollsStore.clearHistory(props.token);
}
</script>

<template>
  <div>
    <button
      type="button"
      aria-label="Открыть панель бросков"
      data-testid="dice-roller-fab"
      class="fixed right-4 bottom-4 z-30 inline-flex min-h-12 items-center gap-2 rounded-full border border-amber-400/50 bg-slate-900/95 px-4 py-2.5 text-sm font-semibold text-amber-300 shadow-[0_8px_28px_rgba(2,6,23,0.75)] backdrop-blur-sm transition hover:border-amber-300 hover:bg-slate-800 active:scale-[0.98] sm:right-6 sm:bottom-6"
      @click="openDrawer"
    >
      <svg
        viewBox="0 0 24 24"
        class="h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M12 2.5 20.5 7.25v9.5L12 21.5 3.5 16.75v-9.5L12 2.5Z"
        />
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M12 2.5 8 10.5h8L12 2.5Zm-8.5 4.75L8 10.5l-4.5 6.25m17-9.5L16 10.5l4.5 6.25M8 10.5 12 21.5l4-11"
        />
      </svg>
      <span>Кубики</span>
      <span
        v-if="rollsStore.unreadCount > 0 && !rollsStore.drawerOpen"
        data-testid="dice-unread-badge"
        class="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-slate-950"
      >
        {{ rollsStore.unreadCount > 99 ? '99+' : rollsStore.unreadCount }}
      </span>
    </button>

    <div
      v-if="rollsStore.drawerOpen"
      class="fixed inset-0 z-40 flex justify-end bg-slate-950/75 backdrop-blur-xs"
      @click.self="closeDrawer"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Броски дайсов и случайные числа"
        class="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-slate-900 shadow-2xl"
      >
        <header class="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
          <div>
            <h2 class="text-base font-bold text-slate-100">
              Кубики и случайные числа
            </h2>
            <p class="text-xs text-slate-400">
              Броски синхронизируются в реальном времени
            </p>
          </div>

          <button
            type="button"
            aria-label="Закрыть панель бросков"
            class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-lg font-semibold text-slate-300 transition hover:bg-slate-700 hover:text-white"
            @click="closeDrawer"
          >
            ×
          </button>
        </header>

        <div class="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <div
            class="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1"
            role="tablist"
            aria-label="Режим генерации"
          >
            <button
              type="button"
              role="tab"
              :aria-selected="mode === 'DICE'"
              :class="[
                'min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                mode === 'DICE'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800',
              ]"
              @click="
                mode = 'DICE';
                validationError = null;
              "
            >
              Дайсы (D&amp;D)
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="mode === 'RANGE'"
              :class="[
                'min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                mode === 'RANGE'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800',
              ]"
              @click="
                mode = 'RANGE';
                validationError = null;
              "
            >
              Случайное число
            </button>
          </div>

          <form
            class="mt-3.5 space-y-3.5 rounded-2xl border border-slate-800 bg-slate-950/70 p-3.5"
            @submit.prevent="submitRoll"
          >
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                :aria-pressed="!isPrivate"
                :class="[
                  'flex flex-col items-start rounded-xl border px-3 py-2 text-left transition',
                  !isPrivate
                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700',
                ]"
                @click="isPrivate = false"
              >
                <span class="text-xs font-semibold">В открытую</span>
                <span class="text-[11px] opacity-80">Видно всем</span>
              </button>

              <button
                type="button"
                :aria-pressed="isPrivate"
                :class="[
                  'flex flex-col items-start rounded-xl border px-3 py-2 text-left transition',
                  isPrivate
                    ? 'border-purple-400/70 bg-purple-500/20 text-purple-100'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700',
                ]"
                @click="isPrivate = true"
              >
                <span class="text-xs font-semibold">В закрытую</span>
                <span class="text-[11px] opacity-80">{{ privateDescription }}</span>
              </button>
            </div>

            <template v-if="mode === 'DICE'">
              <div>
                <span class="block text-xs font-medium text-slate-400">
                  Быстрый выбор дайса
                </span>
                <div class="mt-1.5 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                  <button
                    v-for="preset in DND_PRESETS"
                    :key="preset"
                    type="button"
                    :class="[
                      'min-h-9 rounded-lg border px-1.5 py-1 text-xs font-bold transition',
                      selectedSides === preset
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:text-white',
                    ]"
                    @click="selectPreset(preset)"
                  >
                    d{{ preset }}
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    for="roll-sides"
                    class="block text-xs font-medium text-slate-300"
                  >
                    Грани (dN)
                  </label>
                  <input
                    id="roll-sides"
                    v-model="sidesInput"
                    type="number"
                    min="2"
                    max="1000"
                    step="1"
                    class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                </div>

                <div>
                  <label
                    for="roll-count"
                    class="block text-xs font-medium text-slate-300"
                  >
                    Кол-во
                  </label>
                  <input
                    id="roll-count"
                    v-model="countInput"
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                </div>

                <div>
                  <label
                    for="roll-modifier"
                    class="block text-xs font-medium text-slate-300"
                  >
                    Модификатор
                  </label>
                  <input
                    id="roll-modifier"
                    v-model="modifierInput"
                    type="number"
                    step="1"
                    class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                </div>
              </div>
            </template>

            <template v-else>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label
                    for="roll-min"
                    class="block text-xs font-medium text-slate-300"
                  >
                    От
                  </label>
                  <input
                    id="roll-min"
                    v-model="minInput"
                    type="number"
                    step="1"
                    class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                </div>

                <div>
                  <label
                    for="roll-max"
                    class="block text-xs font-medium text-slate-300"
                  >
                    До
                  </label>
                  <input
                    id="roll-max"
                    v-model="maxInput"
                    type="number"
                    step="1"
                    class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                </div>
              </div>
            </template>

            <div>
              <label
                for="roll-label"
                class="block text-xs font-medium text-slate-300"
              >
                Комментарий (необязательно)
              </label>
              <input
                id="roll-label"
                v-model="labelInput"
                type="text"
                maxlength="120"
                placeholder="Например: Проверка скрытности"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              >
            </div>

            <p
              v-if="validationError || rollsStore.error"
              class="text-xs text-rose-300"
              role="alert"
            >
              {{ validationError || rollsStore.error }}
            </p>

            <button
              type="submit"
              :disabled="rollsStore.submitting"
              :class="[
                'min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50',
                isPrivate
                  ? 'bg-purple-500 text-white hover:bg-purple-400'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400',
              ]"
            >
              {{ rollsStore.submitting ? 'Бросок...' : actionButtonText }}
            </button>
          </form>

          <div class="mt-5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  История бросков
                </h3>
                <span class="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-300">
                  {{ rollsStore.rolls.length }}
                </span>
              </div>

              <button
                v-if="role === 'GM' && rollsStore.rolls.length > 0"
                type="button"
                :disabled="rollsStore.clearing"
                class="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                @click="handleClearHistory"
              >
                {{ rollsStore.clearing ? 'Очистка...' : 'Очистить историю' }}
              </button>
            </div>

            <p
              v-if="rollsStore.loading && rollsStore.rolls.length === 0"
              class="mt-3 text-xs text-slate-400"
            >
              Загрузка истории бросков...
            </p>

            <p
              v-else-if="rollsStore.rolls.length === 0"
              class="mt-3 rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500"
            >
              Бросков пока нет. Выберите кубик или диапазон выше.
            </p>

            <ul
              v-else
              class="mt-3 space-y-2.5"
            >
              <li
                v-for="roll in rollsStore.rolls"
                :key="roll.id"
                :data-roll-private="roll.isPrivate ? 'true' : 'false'"
                :class="[
                  'rounded-xl border p-3',
                  roll.isPrivate
                    ? 'border-purple-500/35 bg-purple-950/20'
                    : 'border-slate-800 bg-slate-950/70',
                ]"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="text-sm font-semibold text-slate-100">
                        {{ roll.rollerName }}
                      </span>
                      <span
                        :class="[
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          roll.isPrivate
                            ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                            : 'border-sky-500/30 bg-sky-500/10 text-sky-300',
                        ]"
                      >
                        {{ rollPrivacyLabel(roll) }}
                      </span>
                    </div>

                    <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span class="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                        {{ roll.formula }}
                      </span>
                      <span
                        v-if="formatRollBreakdown(roll)"
                        class="font-mono text-[11px] text-slate-400"
                      >
                        {{ formatRollBreakdown(roll) }}
                      </span>
                      <span class="text-[11px] text-slate-500">
                        {{ formatDateTime(roll.createdAt) }}
                      </span>
                    </div>

                    <p
                      v-if="roll.label"
                      class="mt-1 break-words text-xs text-slate-300"
                    >
                      {{ roll.label }}
                    </p>
                  </div>

                  <div class="shrink-0 text-right">
                    <span
                      :class="[
                        'inline-flex min-w-11 items-center justify-center rounded-xl border px-2.5 py-1 text-xl font-extrabold tabular-nums',
                        isSingleD20Crit(roll)
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                          : isSingleD20Fumble(roll)
                            ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                            : 'border-slate-700 bg-slate-900 text-amber-300',
                      ]"
                    >
                      {{ roll.total }}
                    </span>
                    <span
                      v-if="isSingleD20Crit(roll)"
                      class="mt-0.5 block text-[10px] font-bold uppercase text-emerald-300"
                    >
                      Крит 20
                    </span>
                    <span
                      v-else-if="isSingleD20Fumble(roll)"
                      class="mt-0.5 block text-[10px] font-bold uppercase text-rose-300"
                    >
                      Провал 1
                    </span>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
