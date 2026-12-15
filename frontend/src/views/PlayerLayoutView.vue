<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import CharacterGmNotesSection from '../components/player/CharacterGmNotesSection.vue';
import CharacterHeader from '../components/player/CharacterHeader.vue';
import CharacterInventorySection from '../components/player/CharacterInventorySection.vue';
import CharacterSkillsSection from '../components/player/CharacterSkillsSection.vue';
import CharacterSpellsSection from '../components/player/CharacterSpellsSection.vue';
import CharacterStatsSection from '../components/player/CharacterStatsSection.vue';
import PartyTab from '../components/player/PartyTab.vue';
import PlayerNotebookSection from '../components/player/PlayerNotebookSection.vue';
import QuestsTab from '../components/player/QuestsTab.vue';
import RelationsTab from '../components/player/RelationsTab.vue';
import SpendStatModal from '../components/player/SpendStatModal.vue';
import CallPersistentHost from '../components/shared/CallPersistentHost.vue';
import CallTab from '../components/shared/CallTab.vue';
import DiceRollerDrawer from '../components/shared/DiceRollerDrawer.vue';
import { useCallStore } from '../stores/call';
import { usePlayerStore } from '../stores/player';
import type { StatName } from '../types/api';
import { STAT_LABELS } from '../utils/formatters';
import AccessDeniedView from './AccessDeniedView.vue';

type PlayerTab = 'character' | 'party' | 'quests' | 'relations' | 'call';

const route = useRoute();
const playerStore = usePlayerStore();
const callStore = useCallStore();

const activeTab = ref<PlayerTab>('character');
const statToSpend = ref<StatName | null>(null);

const routeToken = computed(() => {
  const raw = route.params.token;
  return typeof raw === 'string' ? raw : '';
});

const tabs = computed<Array<{ id: PlayerTab; label: string }>>(() => {
  const base: Array<{ id: PlayerTab; label: string }> = [
    { id: 'character', label: 'Персонаж' },
    { id: 'party', label: 'Партия' },
    { id: 'quests', label: 'Квесты' },
    { id: 'relations', label: 'Отношения' },
  ];
  if (callStore.enabled) {
    base.push({ id: 'call', label: 'Звонок' });
  }
  return base;
});

const isCallTab = computed(() => activeTab.value === 'call');

watch(
  () => callStore.enabled,
  (isEnabled) => {
    if (!isEnabled && activeTab.value === 'call') {
      activeTab.value = 'character';
    }
  },
);

const selectedStatLabel = computed(() =>
  statToSpend.value ? STAT_LABELS[statToSpend.value] : '',
);

const selectedStatCurrentValue = computed(() => {
  if (!statToSpend.value || !playerStore.character) {
    return 0;
  }
  return playerStore.character[statToSpend.value];
});

watch(
  routeToken,
  (nextToken) => {
    statToSpend.value = null;
    activeTab.value = 'character';
    void playerStore.initSession(nextToken);
  },
  { immediate: true },
);

onUnmounted(() => {
  playerStore.disconnectEvents();
  void callStore.reset();
});

function openSpendModal(stat: StatName): void {
  statToSpend.value = stat;
}

function closeSpendModal(): void {
  if (!playerStore.spendingStat) {
    statToSpend.value = null;
  }
}

async function confirmSpendStat(): Promise<void> {
  if (!statToSpend.value) {
    return;
  }
  await playerStore.spendStat(statToSpend.value);
  statToSpend.value = null;
}

function retryLoad(): void {
  void playerStore.initSession(routeToken.value);
}
</script>

<template>
  <AccessDeniedView v-if="playerStore.accessDenied" />

  <div
    v-else
    :class="
      isCallTab
        ? 'mx-auto flex h-dvh w-full max-w-none flex-col px-2 pt-2 pb-2 sm:px-4 sm:pt-3 sm:pb-3'
        : 'mx-auto min-h-screen w-full max-w-3xl px-3 pt-3 pb-10 sm:px-6 sm:pt-6'
    "
  >
    <div
      v-if="playerStore.loading && !playerStore.character"
      class="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center"
      role="status"
    >
      <div
        class="h-9 w-9 animate-spin rounded-full border-2 border-amber-400 border-t-transparent"
      />
      <p class="text-sm text-slate-400">
        Загрузка листа персонажа...
      </p>
    </div>

    <div
      v-else-if="playerStore.error && !playerStore.character"
      class="mx-auto mt-12 max-w-md rounded-2xl border border-rose-500/30 bg-slate-900/90 p-5 text-center"
    >
      <p class="text-sm text-rose-300">
        {{ playerStore.error }}
      </p>
      <button
        type="button"
        class="mt-4 min-h-11 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400"
        @click="retryLoad"
      >
        Повторить
      </button>
    </div>

    <template v-else-if="playerStore.character">
      <nav
        :class="[
          'z-20 grid gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/95 p-1.5 shadow-lg backdrop-blur-sm',
          callStore.enabled ? 'grid-cols-5' : 'grid-cols-4',
          isCallTab ? 'mb-2.5 shrink-0' : 'sticky top-2 mb-4',
        ]"
        role="tablist"
        aria-label="Разделы панели игрока"
      >
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :data-testid="`player-tab-${tab.id}`"
          :class="[
            'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-semibold transition sm:px-2 sm:text-sm',
            activeTab === tab.id
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-300 hover:bg-slate-800 hover:text-slate-100',
          ]"
          @click="activeTab = tab.id"
        >
          <span class="truncate">{{ tab.label }}</span>
          <span
            v-if="tab.id === 'call' && (callStore.isActive || callStore.inCall)"
            data-testid="call-tab-live-badge"
            :class="[
              'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
              activeTab === 'call'
                ? 'bg-slate-950/20 text-slate-950'
                : 'bg-emerald-500/20 text-emerald-300',
            ]"
          >
            <span
              :class="[
                'h-1.5 w-1.5 animate-pulse rounded-full',
                activeTab === 'call' ? 'bg-slate-950' : 'bg-emerald-400',
              ]"
            />
            Live
          </span>
        </button>
      </nav>

      <div
        v-if="playerStore.error"
        class="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
        role="alert"
      >
        <span>{{ playerStore.error }}</span>
        <button
          type="button"
          class="shrink-0 font-semibold text-rose-300 underline"
          @click="playerStore.clearError"
        >
          Скрыть
        </button>
      </div>

      <div
        v-if="activeTab === 'character'"
        class="space-y-4"
      >
        <CharacterHeader
          :character="playerStore.character"
          :mutating="playerStore.mutating"
          :uploading-avatar="playerStore.uploadingAvatar"
          :create-effect="playerStore.createEffect"
          :update-effect="playerStore.updateEffect"
          :delete-effect="playerStore.deleteEffect"
          @level-up="playerStore.levelUp()"
          @upload-avatar="(file) => playerStore.uploadAvatar(file)"
        />

        <CharacterStatsSection
          :character="playerStore.character"
          :spending="playerStore.spendingStat"
          :mutating="playerStore.mutating"
          :save-character="playerStore.updateCharacter"
          @select-stat="openSpendModal"
        />

        <CharacterSkillsSection
          :skills="playerStore.character.skills"
          :mutating="playerStore.mutating"
          :create-skill="playerStore.createSkill"
          :update-skill="playerStore.updateSkill"
          :delete-skill="playerStore.deleteSkill"
        />

        <CharacterSpellsSection
          :spells="playerStore.character.spells"
          :mutating="playerStore.mutating"
          :create-spell="playerStore.createSpell"
          :update-spell="playerStore.updateSpell"
          :delete-spell="playerStore.deleteSpell"
        />

        <CharacterInventorySection
          :items="playerStore.character.inventory"
          :mutating="playerStore.mutating"
          :create-item="playerStore.createInventoryItem"
          :update-item="playerStore.updateInventoryItem"
          :delete-item="playerStore.deleteInventoryItem"
        />

        <CharacterGmNotesSection :notes="playerStore.character.notes" />

        <PlayerNotebookSection
          :notes="playerStore.character.playerNotes"
          :submitting="playerStore.noteSubmitting"
          :create-note="playerStore.createPlayerNote"
          :update-note="playerStore.updatePlayerNote"
          :delete-note="playerStore.deletePlayerNote"
        />
      </div>

      <PartyTab
        v-else-if="activeTab === 'party'"
        :party="playerStore.party"
        :loading="playerStore.partyLoading"
      />

      <QuestsTab
        v-else-if="activeTab === 'quests'"
        :quests="playerStore.quests"
        :loading="playerStore.questsLoading"
      />

      <RelationsTab v-else-if="activeTab === 'relations'" />

      <CallTab
        v-else-if="activeTab === 'call' && callStore.enabled"
        :token="routeToken"
        role="PLAYER"
      />

      <SpendStatModal
        :open="statToSpend !== null"
        :stat-label="selectedStatLabel"
        :current-value="selectedStatCurrentValue"
        :loading="playerStore.spendingStat"
        @confirm="confirmSpendStat"
        @cancel="closeSpendModal"
      />

      <CallPersistentHost
        :token="routeToken"
        :is-call-tab-active="isCallTab"
        @open-call-tab="activeTab = 'call'"
      />

      <DiceRollerDrawer
        :token="routeToken"
        role="PLAYER"
      />
    </template>
  </div>
</template>
