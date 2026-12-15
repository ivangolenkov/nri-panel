<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { Track } from 'livekit-client';
import type { CallParticipantSnapshot } from '../../services/livekit';

const props = defineProps<{
  participant: CallParticipantSnapshot;
  volume: number;
  isPinned: boolean;
  isFeatured: boolean;
  canPin: boolean;
  pinBusy?: boolean;
}>();

const emit = defineEmits<{
  'update:volume': [value: number];
  'toggle-pin': [identity: string];
}>();

const videoEl = ref<HTMLVideoElement | null>(null);
let attachedTrack: Track | null = null;

const initials = computed(() => {
  const parts = props.participant.name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
});

const volumePercent = computed(() => Math.round(props.volume * 100));

function detachCurrentTrack(): void {
  if (attachedTrack && videoEl.value) {
    attachedTrack.detach(videoEl.value);
  }
  attachedTrack = null;
}

watch(
  [() => props.participant.cameraTrack, videoEl],
  ([nextTrack, el]) => {
    detachCurrentTrack();
    if (nextTrack && el) {
      nextTrack.attach(el);
      attachedTrack = nextTrack;
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  detachCurrentTrack();
});

function handleVolumeInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const parsed = Number.parseFloat(target.value);
  if (Number.isFinite(parsed)) {
    emit('update:volume', parsed / 100);
  }
}
</script>

<template>
  <article
    :data-testid="`call-participant-${participant.identity}`"
    :data-speaking="participant.isSpeaking ? 'true' : 'false'"
    :data-pinned="isPinned ? 'true' : 'false'"
    :data-mic-enabled="participant.micEnabled ? 'true' : 'false'"
    :class="[
      'relative flex w-44 shrink-0 flex-col overflow-hidden rounded-xl border bg-slate-950/90 transition lg:w-full',
      isPinned
        ? 'border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,0.3)]'
        : participant.isSpeaking
          ? 'border-emerald-400 shadow-[0_0_0_2px_rgba(52,211,153,0.35)]'
          : isFeatured
            ? 'border-slate-600'
            : 'border-slate-800',
    ]"
  >
    <div class="relative aspect-video w-full overflow-hidden bg-slate-900">
      <video
        v-if="participant.cameraEnabled && participant.cameraTrack"
        ref="videoEl"
        autoplay
        playsinline
        :muted="participant.isLocal"
        class="h-full w-full object-cover"
      />

      <div
        v-else
        class="flex h-full w-full items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950"
      >
        <div
          :class="[
            'flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 transition',
            participant.isSpeaking
              ? 'border-emerald-400 ring-4 ring-emerald-500/20'
              : participant.role === 'GM'
                ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-800 text-slate-200',
          ]"
        >
          <img
            v-if="participant.avatarUrl"
            :src="participant.avatarUrl"
            :alt="participant.name"
            class="h-full w-full object-cover"
          >
          <span
            v-else
            class="text-sm font-bold tracking-wide"
          >
            {{ initials }}
          </span>
        </div>
      </div>

      <!-- Top-left pinned badge (for players or visual confirmation) -->
      <span
        v-if="isPinned"
        class="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full border border-amber-400/60 bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
        title="Закреплён мастером на главном экране"
      >
        <svg
          viewBox="0 0 24 24"
          class="h-3 w-3"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M16 3a1 1 0 0 1 .707.293l4 4a1 1 0 0 1-.238 1.592l-3.71 1.855-.966 3.864a1 1 0 0 1-1.677.464L11.5 12.45l-5.793 5.793a1 1 0 1 1-1.414-1.414L10.086 11.036 7.47 8.42a1 1 0 0 1 .464-1.677l3.864-.966 1.855-3.71A1 1 0 0 1 14.55 1.5l1.45 1.5Z" />
        </svg>
      </span>

      <!-- Top-right controls: muted mic icon + GM pin toggle -->
      <div class="absolute top-1.5 right-1.5 flex items-center gap-1">
        <span
          v-if="!participant.micEnabled"
          :data-testid="`call-participant-muted-${participant.identity}`"
          class="flex h-6 w-6 items-center justify-center rounded-full bg-rose-600/95 text-white shadow-sm"
          title="Микрофон выключен"
          aria-label="Микрофон выключен"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23M12 19v3m-4 0h8M3 3l18 18"
            />
          </svg>
        </span>

        <button
          v-if="canPin"
          type="button"
          :data-testid="`call-pin-btn-${participant.identity}`"
          :disabled="pinBusy"
          :aria-pressed="isPinned"
          :aria-label="isPinned ? `Открепить ${participant.name}` : `Закрепить ${participant.name}`"
          :title="isPinned ? 'Открепить с главного экрана' : 'Закрепить на главном экране для всех'"
          :class="[
            'flex h-6 w-6 items-center justify-center rounded-full border transition disabled:opacity-50',
            isPinned
              ? 'border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400'
              : 'border-slate-700 bg-slate-950/80 text-slate-300 hover:border-amber-400/70 hover:text-amber-200',
          ]"
          @click="emit('toggle-pin', participant.identity)"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1v3.76Z"
            />
          </svg>
        </button>
      </div>

      <!-- Bottom overlay: name + GM tag + speaking dot -->
      <div
        class="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-transparent px-2 pt-4 pb-1.5"
      >
        <div class="flex min-w-0 items-center gap-1">
          <span
            v-if="participant.role === 'GM'"
            class="shrink-0 rounded bg-amber-500/25 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-200"
          >
            ГМ
          </span>
          <span class="truncate text-[11px] font-semibold text-slate-100">
            {{ participant.name }}<span
              v-if="participant.isLocal"
              class="ml-0.5 font-normal text-slate-400"
            >(Вы)</span>
          </span>
        </div>

        <span
          v-if="participant.isSpeaking"
          class="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
          title="Говорит"
        />
      </div>
    </div>

    <!-- Compact local volume slider for remote participants -->
    <div
      v-if="!participant.isLocal"
      class="flex items-center gap-1.5 border-t border-slate-800/80 bg-slate-950 px-2 py-1"
    >
      <svg
        viewBox="0 0 24 24"
        class="h-3 w-3 shrink-0 text-slate-400"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          d="M11 5 6 9H2v6h4l5 4V5Zm4.54 3.46a5 5 0 0 1 0 7.07"
        />
      </svg>
      <input
        :id="`call-volume-${participant.identity}`"
        type="range"
        min="0"
        max="100"
        step="5"
        :value="volumePercent"
        :aria-label="`Громкость участника ${participant.name}`"
        class="h-1 flex-1 cursor-pointer accent-amber-400"
        @input="handleVolumeInput"
      >
      <span class="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-slate-400">
        {{ volumePercent }}%
      </span>
    </div>
  </article>
</template>
