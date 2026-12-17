<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { RemoteAudioTrack } from 'livekit-client';
import { formatRecordingDuration } from '../../services/call-recorder';
import { useCallStore } from '../../stores/call';

const props = defineProps<{
  token: string;
  isCallTabActive: boolean;
}>();

const emit = defineEmits<{
  'open-call-tab': [];
}>();

const callStore = useCallStore();
const audioContainerEl = ref<HTMLDivElement | null>(null);

const attachedAudioElements = new Map<
  string,
  { track: RemoteAudioTrack; el: HTMLAudioElement }
>();

const miniBarLabel = computed(() => {
  if (callStore.connectionState === 'reconnecting') {
    return 'Переподключение...';
  }
  if (callStore.activeSpeaker) {
    return `Говорит: ${callStore.activeSpeaker.name}`;
  }
  return `В звонке · ${callStore.participants.length}`;
});

const formattedMiniRecDuration = computed(() =>
  formatRecordingDuration(callStore.recordingDurationSeconds),
);

function syncRemoteAudioTracks(): void {
  const container = audioContainerEl.value;
  if (!container) {
    return;
  }

  const nextTracks = new Map<string, RemoteAudioTrack>();
  for (const participant of callStore.participants) {
    if (!participant.isLocal && participant.audioTrack) {
      nextTracks.set(participant.identity, participant.audioTrack);
    }
  }

  for (const [identity, entry] of Array.from(attachedAudioElements.entries())) {
    const nextTrack = nextTracks.get(identity);
    if (!nextTrack || nextTrack !== entry.track) {
      entry.track.detach(entry.el);
      entry.el.remove();
      attachedAudioElements.delete(identity);
    }
  }

  for (const [identity, track] of nextTracks.entries()) {
    let entry = attachedAudioElements.get(identity);
    if (!entry) {
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.dataset.participantIdentity = identity;
      track.attach(audioEl);
      container.appendChild(audioEl);
      entry = { track, el: audioEl };
      attachedAudioElements.set(identity, entry);
    }

    const volume = callStore.getParticipantVolume(identity);
    if (typeof track.setVolume === 'function') {
      track.setVolume(volume);
    }
    entry.el.volume = volume;
  }
}

function cleanupAllRemoteAudio(): void {
  for (const entry of attachedAudioElements.values()) {
    entry.track.detach(entry.el);
    entry.el.remove();
  }
  attachedAudioElements.clear();
}

watch(
  [() => callStore.participants, () => callStore.participantVolumes, audioContainerEl],
  () => {
    syncRemoteAudioTracks();
  },
  { immediate: true, deep: false },
);

watch(
  () => props.token,
  (nextToken) => {
    if (nextToken && nextToken.trim().length > 0) {
      void callStore.loadStatus(nextToken);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  cleanupAllRemoteAudio();
});

async function handleLeave(): Promise<void> {
  await callStore.leaveCall();
}

async function handleStopRecording(): Promise<void> {
  await callStore.stopRecording();
}
</script>

<template>
  <div v-if="callStore.enabled">
    <!-- Persistent remote audio host: keeps voice alive across all tabs -->
    <div
      ref="audioContainerEl"
      class="sr-only"
      aria-hidden="true"
    />

    <!-- Floating Mini-Bar shown only while in call AND viewing another tab -->
    <div
      v-if="callStore.inCall && !isCallTabActive"
      data-testid="call-mini-bar"
      class="fixed right-3 bottom-[4.5rem] left-3 z-30 flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/50 bg-slate-900/95 px-3 py-2 shadow-[0_10px_32px_rgba(2,6,23,0.85)] backdrop-blur-sm sm:right-40 sm:bottom-6 sm:left-auto sm:min-w-72"
    >
      <button
        type="button"
        data-testid="call-mini-return-btn"
        class="flex min-w-0 flex-1 items-center gap-2 text-left"
        @click="emit('open-call-tab')"
      >
        <span class="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
        <span class="truncate text-xs font-semibold text-slate-100 hover:text-amber-200">
          {{ miniBarLabel }}
        </span>
        <span
          v-if="callStore.isRecording"
          data-testid="call-mini-rec-badge"
          class="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white"
        >
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          REC {{ formattedMiniRecDuration }}
        </span>
        <span
          v-else-if="callStore.otherActiveRecorders.length > 0"
          data-testid="call-mini-remote-rec-badge"
          class="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold text-rose-200"
        >
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
          REC
        </span>
      </button>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          v-if="callStore.isRecording"
          type="button"
          data-testid="call-mini-stop-rec-btn"
          :disabled="callStore.recordingBusy"
          aria-label="Остановить запись"
          title="Остановить запись"
          class="flex h-9 w-9 items-center justify-center rounded-full border border-rose-400/70 bg-rose-600/90 text-white transition hover:bg-rose-500 disabled:opacity-50"
          @click="handleStopRecording"
        >
          <span class="h-2.5 w-2.5 rounded-[2px] bg-white" />
        </button>
        <button
          type="button"
          data-testid="call-mini-mic-btn"
          :aria-pressed="callStore.micEnabled"
          :aria-label="callStore.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'"
          :title="callStore.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'"
          :class="[
            'flex h-9 w-9 items-center justify-center rounded-full border transition',
            callStore.micEnabled
              ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
              : 'border-rose-500 bg-rose-600 text-white hover:bg-rose-500',
          ]"
          @click="callStore.toggleMic()"
        >
          <svg
            v-if="callStore.micEnabled"
            viewBox="0 0 24 24"
            class="h-4 w-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3m-4 0h8"
            />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            class="h-4 w-4"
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
        </button>

        <button
          type="button"
          data-testid="call-mini-cam-btn"
          :aria-pressed="callStore.cameraEnabled"
          :aria-label="callStore.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'"
          :title="callStore.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'"
          :class="[
            'flex h-9 w-9 items-center justify-center rounded-full border transition',
            callStore.cameraEnabled
              ? 'border-sky-400/70 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700',
          ]"
          @click="callStore.toggleCamera()"
        >
          <svg
            v-if="callStore.cameraEnabled"
            viewBox="0 0 24 24"
            class="h-4 w-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="m15 10 4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14v-4ZM4 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"
            />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            class="h-4 w-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M10.66 6H13a2 2 0 0 1 2 2v2.34l1 1L20.553 7.724A1 1 0 0 1 22 8.618v6.764a1 1 0 0 1-1.447.894L16 14v.34M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2M3 3l18 18"
            />
          </svg>
        </button>

        <button
          type="button"
          data-testid="call-mini-leave-btn"
          aria-label="Выйти из звонка"
          title="Выйти из звонка"
          class="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white transition hover:bg-rose-500"
          @click="handleLeave"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-4 w-4"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"
              transform="rotate(135 12 12)"
            />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>
