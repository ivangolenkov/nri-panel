<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { Track } from 'livekit-client';
import {
  formatRecordingBytes,
  formatRecordingDuration,
  type RecordingMode,
} from '../../services/call-recorder';
import { useCallStore } from '../../stores/call';
import type { UserRole } from '../../types/api';
import CallParticipantTile from './CallParticipantTile.vue';

const props = defineProps<{
  token: string;
  role: UserRole;
}>();

const callStore = useCallStore();
const showDevicePopover = ref(false);
const showRecordPopover = ref(false);
const selectedRecordMode = ref<RecordingMode>('video');
const spotlightVideoEl = ref<HTMLVideoElement | null>(null);
let attachedSpotlightTrack: Track | null = null;

const formattedRecordingDuration = computed(() =>
  formatRecordingDuration(callStore.recordingDurationSeconds),
);

const formattedRecordingSize = computed(() =>
  formatRecordingBytes(callStore.recordingBytesWritten),
);

const otherRecordersLabel = computed(() =>
  callStore.otherActiveRecorders.map((item) => item.displayName).join(', '),
);

const canScreenShare = computed(
  () =>
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function',
);

const spotlightParticipant = computed(() => callStore.spotlight.participant);
const spotlightReason = computed(() => callStore.spotlight.reason);

const spotlightTrack = computed<Track | null>(() => {
  const participant = spotlightParticipant.value;
  if (!participant) {
    return null;
  }
  if (spotlightReason.value === 'screen' && participant.screenShareTrack) {
    return participant.screenShareTrack;
  }
  if (participant.cameraEnabled && participant.cameraTrack) {
    return participant.cameraTrack;
  }
  return null;
});

const spotlightIsScreen = computed(
  () =>
    spotlightReason.value === 'screen' &&
    Boolean(spotlightParticipant.value?.screenShareTrack),
);

const spotlightInitials = computed(() => {
  const name = spotlightParticipant.value?.name ?? '';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
});

function detachSpotlightTrack(): void {
  if (attachedSpotlightTrack && spotlightVideoEl.value) {
    attachedSpotlightTrack.detach(spotlightVideoEl.value);
  }
  attachedSpotlightTrack = null;
}

watch(
  [spotlightTrack, spotlightVideoEl],
  ([nextTrack, el]) => {
    detachSpotlightTrack();
    if (nextTrack && el) {
      nextTrack.attach(el);
      attachedSpotlightTrack = nextTrack;
    }
  },
  { immediate: true },
);

function handleDeviceChange(): void {
  if (callStore.permissionState === 'granted') {
    void callStore.ensureMediaPermissionsAndDevices();
  }
}

onMounted(() => {
  void callStore.ensureMediaPermissionsAndDevices();
  if (
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.addEventListener === 'function'
  ) {
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
  }
});

onBeforeUnmount(() => {
  detachSpotlightTrack();
  if (
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.removeEventListener === 'function'
  ) {
    navigator.mediaDevices.removeEventListener(
      'devicechange',
      handleDeviceChange,
    );
  }
});

async function handleJoin(): Promise<void> {
  await callStore.joinCall(props.token);
}

async function handleLeave(): Promise<void> {
  showDevicePopover.value = false;
  showRecordPopover.value = false;
  await callStore.leaveCall();
}

function toggleDevicePopover(): void {
  showRecordPopover.value = false;
  showDevicePopover.value = !showDevicePopover.value;
}

function toggleRecordPopover(): void {
  showDevicePopover.value = false;
  showRecordPopover.value = !showRecordPopover.value;
}

async function handleStartRecording(): Promise<void> {
  showRecordPopover.value = false;
  await callStore.startRecording(selectedRecordMode.value);
}

async function handleStopRecording(): Promise<void> {
  showRecordPopover.value = false;
  await callStore.stopRecording();
}

async function handleTogglePin(identity: string): Promise<void> {
  const nextIdentity = callStore.pinnedIdentity === identity ? null : identity;
  await callStore.pinParticipant(props.token, nextIdentity);
}

async function handleUnpin(): Promise<void> {
  await callStore.pinParticipant(props.token, null);
}

function handleAudioDeviceChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  void callStore.selectAudioDevice(target.value);
}

function handleVideoDeviceChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  void callStore.selectVideoDevice(target.value);
}
</script>

<template>
  <section
    data-testid="call-fullscreen-tab"
    aria-label="Экран звонка партии"
    class="flex min-h-0 flex-1 flex-col gap-3"
  >
    <!-- Global banners (errors / audio autoplay unlock) -->
    <div
      v-if="callStore.error"
      class="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200"
      role="alert"
    >
      <span>{{ callStore.error }}</span>
      <button
        type="button"
        class="shrink-0 font-semibold text-rose-300 underline"
        @click="callStore.clearError()"
      >
        Скрыть
      </button>
    </div>

    <div
      v-if="callStore.recordingError"
      data-testid="call-recording-error"
      class="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200"
      role="alert"
    >
      <span>{{ callStore.recordingError }}</span>
      <button
        type="button"
        class="shrink-0 font-semibold text-rose-300 underline"
        @click="callStore.clearRecordingError()"
      >
        Скрыть
      </button>
    </div>

    <div
      v-if="callStore.lastSavedRecording"
      data-testid="call-recording-saved-banner"
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/55 px-3.5 py-2.5 text-xs text-emerald-200"
    >
      <span>
        Запись сохранена:
        <strong class="font-semibold text-emerald-100">{{ callStore.lastSavedRecording.fileName }}</strong>
        ({{ callStore.lastSavedRecording.mode === 'video' ? 'Видео + аудио' : 'Только аудио' }} ·
        {{ formatRecordingDuration(callStore.lastSavedRecording.durationSeconds) }} ·
        {{ formatRecordingBytes(callStore.lastSavedRecording.bytesWritten) }})
      </span>
      <button
        type="button"
        class="shrink-0 font-semibold text-emerald-300 underline"
        @click="callStore.clearLastSavedRecording()"
      >
        Скрыть
      </button>
    </div>

    <div
      v-if="callStore.audioPlaybackBlocked"
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/60 px-3.5 py-2.5 text-xs text-amber-200"
    >
      <span>Браузер заблокировал автовоспроизведение звука звонка.</span>
      <button
        type="button"
        class="min-h-8 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
        @click="callStore.unlockAudio()"
      >
        Включить звук
      </button>
    </div>

    <!-- PRE-JOIN VIEW (fills viewport, requests permissions BEFORE showing device list) -->
    <div
      v-if="!callStore.inCall"
      class="flex flex-1 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-8"
    >
      <div class="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-950/85 p-6 shadow-2xl">
        <div class="text-center">
          <div class="mb-2 flex items-center justify-center gap-2">
            <span
              :class="[
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                callStore.isActive
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300',
              ]"
            >
              <span
                v-if="callStore.isActive"
                class="h-2 w-2 animate-pulse rounded-full bg-emerald-400"
              />
              {{
                callStore.isActive
                  ? `Live · участников: ${callStore.participantCount}`
                  : 'В звонке пока никого нет'
              }}
            </span>
          </div>

          <h2 class="text-lg font-bold text-slate-100">
            Звонок партии
          </h2>
          <p class="mt-1 text-xs text-slate-400">
            При переключении на другие вкладки звонок и звук не прерываются.
          </p>
        </div>

        <!-- Media Permissions & Real Device Selection -->
        <div
          v-if="callStore.permissionState === 'requesting'"
          data-testid="call-permissions-loading"
          class="flex items-center justify-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-4 text-xs text-slate-300"
        >
          <span class="h-4 w-4 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
          <span>Запрашиваем доступ к микрофону и камере...</span>
        </div>

        <div
          v-else-if="callStore.permissionState === 'denied' || callStore.permissionState === 'unsupported'"
          data-testid="call-permissions-error"
          class="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/35 p-3.5 text-xs text-amber-200"
        >
          <p>{{ callStore.permissionError }}</p>
          <button
            v-if="callStore.permissionState === 'denied'"
            type="button"
            data-testid="call-retry-permissions-btn"
            class="min-h-9 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25"
            @click="callStore.ensureMediaPermissionsAndDevices()"
          >
            Запросить доступ повторно
          </button>
        </div>

        <div
          v-else-if="callStore.permissionState === 'granted'"
          data-testid="call-device-selectors"
          class="space-y-3"
        >
          <div v-if="callStore.audioInputs.length > 0">
            <label
              for="call-prejoin-audio-select"
              class="block text-xs font-medium text-slate-300"
            >
              Микрофон
            </label>
            <select
              id="call-prejoin-audio-select"
              :value="callStore.selectedAudioDeviceId"
              class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              @change="handleAudioDeviceChange"
            >
              <option value="">
                Системный по умолчанию
              </option>
              <option
                v-for="device in callStore.audioInputs"
                :key="device.deviceId"
                :value="device.deviceId"
              >
                {{ device.label }}
              </option>
            </select>
          </div>

          <div v-if="callStore.videoInputs.length > 0">
            <label
              for="call-prejoin-video-select"
              class="block text-xs font-medium text-slate-300"
            >
              Камера
            </label>
            <select
              id="call-prejoin-video-select"
              :value="callStore.selectedVideoDeviceId"
              class="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              @change="handleVideoDeviceChange"
            >
              <option value="">
                Системная по умолчанию
              </option>
              <option
                v-for="device in callStore.videoInputs"
                :key="device.deviceId"
                :value="device.deviceId"
              >
                {{ device.label }}
              </option>
            </select>
          </div>
        </div>

        <!-- Pre-join icon toggles for Mic & Camera -->
        <div class="flex items-center justify-center gap-4">
          <button
            type="button"
            data-testid="call-prejoin-mic-btn"
            :aria-pressed="callStore.micEnabled"
            :aria-label="callStore.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'"
            :title="callStore.micEnabled ? 'Микрофон включён' : 'Микрофон выключен'"
            :class="[
              'flex h-12 w-12 items-center justify-center rounded-full border transition',
              callStore.micEnabled
                ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-rose-500/60 bg-rose-600 text-white hover:bg-rose-500',
            ]"
            @click="callStore.toggleMic()"
          >
            <svg
              v-if="callStore.micEnabled"
              viewBox="0 0 24 24"
              class="h-5 w-5"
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
              class="h-5 w-5"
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
            data-testid="call-prejoin-cam-btn"
            :aria-pressed="callStore.cameraEnabled"
            :aria-label="callStore.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'"
            :title="callStore.cameraEnabled ? 'Камера включена' : 'Камера выключена'"
            :class="[
              'flex h-12 w-12 items-center justify-center rounded-full border transition',
              callStore.cameraEnabled
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700',
            ]"
            @click="callStore.toggleCamera()"
          >
            <svg
              v-if="callStore.cameraEnabled"
              viewBox="0 0 24 24"
              class="h-5 w-5"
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
              class="h-5 w-5"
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
        </div>

        <button
          type="button"
          data-testid="call-join-btn"
          class="min-h-12 w-full rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400"
          @click="handleJoin"
        >
          Войти в звонок
        </button>
      </div>
    </div>

    <!-- FULL-SCREEN IN-CALL VIEW: Main Spotlight Stage + Right Sidebar Cameras + Bottom Icon Controls -->
    <template v-else>
      <div class="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <!-- Main Stage (Speaker or GM-Pinned Participant) -->
        <div
          data-testid="call-spotlight-stage"
          :data-spotlight-identity="spotlightParticipant?.identity ?? ''"
          :data-spotlight-reason="spotlightReason"
          :class="[
            'relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-2xl border bg-slate-950 shadow-2xl',
            spotlightReason === 'pinned'
              ? 'border-amber-400/70'
              : spotlightParticipant?.isSpeaking
                ? 'border-emerald-400/70'
                : 'border-slate-800',
          ]"
        >
          <template v-if="spotlightParticipant">
            <video
              v-if="spotlightTrack"
              ref="spotlightVideoEl"
              autoplay
              playsinline
              :muted="spotlightParticipant.isLocal"
              :class="[
                'h-full w-full',
                spotlightIsScreen ? 'bg-black object-contain' : 'object-cover',
              ]"
            />

            <div
              v-else
              class="flex h-full w-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 p-6"
            >
              <div
                :class="[
                  'flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 transition sm:h-36 sm:w-36',
                  spotlightParticipant.isSpeaking
                    ? 'border-emerald-400 ring-8 ring-emerald-500/20'
                    : spotlightParticipant.role === 'GM'
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                      : 'border-slate-700 bg-slate-800 text-slate-200',
                ]"
              >
                <img
                  v-if="spotlightParticipant.avatarUrl"
                  :src="spotlightParticipant.avatarUrl"
                  :alt="spotlightParticipant.name"
                  class="h-full w-full object-cover"
                >
                <span
                  v-else
                  class="text-3xl font-bold tracking-wide sm:text-4xl"
                >
                  {{ spotlightInitials }}
                </span>
              </div>
              <p class="text-sm font-medium text-slate-400">
                Камера выключена
              </p>
            </div>

            <!-- Top-left Spotlight Status Badges -->
            <div class="absolute top-3 left-3 flex flex-wrap items-center gap-2">
              <span
                v-if="spotlightReason === 'pinned'"
                data-testid="call-spotlight-pinned-badge"
                class="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur-xs"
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
                Закреплён мастером
              </span>

              <span
                v-else-if="spotlightIsScreen"
                class="inline-flex items-center gap-1.5 rounded-full border border-sky-400/60 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-sky-200 backdrop-blur-xs"
              >
                Демонстрация экрана
              </span>

              <span
                v-if="spotlightParticipant.isSpeaking"
                class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-emerald-200 backdrop-blur-xs"
              >
                <span class="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Говорит
              </span>

              <span
                v-if="callStore.isRecording"
                data-testid="call-local-recording-badge"
                class="inline-flex items-center gap-1.5 rounded-full border border-rose-500/70 bg-rose-950/85 px-3 py-1 text-xs font-semibold tabular-nums text-rose-100 backdrop-blur-xs"
              >
                <span class="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                REC · {{ callStore.recordingMode === 'video' ? 'Видео' : 'Аудио' }} · {{ formattedRecordingDuration }}
                <span
                  v-if="callStore.recordingBytesWritten > 0"
                  class="text-rose-200/90"
                >
                  · {{ formattedRecordingSize }}
                </span>
              </span>

              <span
                v-if="callStore.otherActiveRecorders.length > 0"
                data-testid="call-remote-recording-badge"
                class="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-rose-200 backdrop-blur-xs"
              >
                <span class="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                REC · Записывает: {{ otherRecordersLabel }}
              </span>
            </div>

            <!-- Top-right GM Unpin button when someone is pinned -->
            <button
              v-if="role === 'GM' && spotlightReason === 'pinned'"
              type="button"
              data-testid="call-spotlight-unpin-btn"
              :disabled="callStore.mutatingPin"
              class="absolute top-3 right-3 rounded-full border border-amber-400/60 bg-slate-950/85 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur-xs transition hover:bg-amber-500/20 disabled:opacity-50"
              @click="handleUnpin"
            >
              Открепить
            </button>

            <!-- Bottom-left Spotlight Participant Label & Muted Mic Icon -->
            <div class="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/85 px-3 py-1.5 backdrop-blur-xs">
              <span
                v-if="spotlightParticipant.role === 'GM'"
                class="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200"
              >
                ГМ
              </span>
              <span class="text-sm font-semibold text-slate-100">
                {{ spotlightParticipant.name }}<span
                  v-if="spotlightParticipant.isLocal"
                  class="ml-1 text-xs font-normal text-slate-400"
                >(Вы)</span>
              </span>
              <span
                v-if="!spotlightParticipant.micEnabled"
                data-testid="call-spotlight-muted-icon"
                class="flex h-6 w-6 items-center justify-center rounded-full bg-rose-600/95 text-white"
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
            </div>
          </template>

          <div
            v-else
            class="flex flex-col items-center gap-2 text-xs text-slate-400"
          >
            <div class="h-7 w-7 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
            <span>Подключаемся к звонку...</span>
          </div>
        </div>

        <!-- Right Sidebar: Participant Camera Tiles -->
        <aside
          data-testid="call-participants-sidebar"
          aria-label="Участники звонка"
          class="flex shrink-0 flex-row gap-2.5 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/80 p-2.5 lg:w-64 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto xl:w-72"
        >
          <div class="hidden items-center justify-between px-1 pb-1 lg:flex">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Участники
            </span>
            <span class="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-200">
              {{ callStore.participants.length }}
            </span>
          </div>

          <CallParticipantTile
            v-for="participant in callStore.participants"
            :key="participant.identity"
            :participant="participant"
            :volume="callStore.getParticipantVolume(participant.identity)"
            :is-pinned="callStore.pinnedIdentity === participant.identity"
            :is-featured="spotlightParticipant?.identity === participant.identity"
            :can-pin="role === 'GM'"
            :pin-busy="callStore.mutatingPin"
            @update:volume="(vol) => callStore.setParticipantVolume(participant.identity, vol)"
            @toggle-pin="handleTogglePin"
          />
        </aside>
      </div>

      <!-- Bottom Icon Control Dock -->
      <footer class="relative flex shrink-0 flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 px-4 py-2.5 shadow-lg">
        <!-- Floating Local Recording Options Popover -->
        <div
          v-if="showRecordPopover && !callStore.isRecording"
          data-testid="call-record-popover"
          class="absolute bottom-full left-1/2 z-20 mb-2 w-full max-w-md -translate-x-1/2 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        >
          <div class="mb-3 flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-100">Локальная запись звонка</span>
            <button
              type="button"
              class="text-xs text-slate-400 hover:text-slate-100"
              @click="showRecordPopover = false"
            >
              Закрыть
            </button>
          </div>

          <div class="space-y-2.5">
            <button
              type="button"
              data-testid="call-record-mode-video"
              :aria-pressed="selectedRecordMode === 'video'"
              :class="[
                'w-full rounded-xl border p-3 text-left transition',
                selectedRecordMode === 'video'
                  ? 'border-rose-400/70 bg-rose-500/15 text-slate-100'
                  : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600',
              ]"
              @click="selectedRecordMode = 'video'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold">Видео + аудио (Canvas)</span>
                <span
                  v-if="selectedRecordMode === 'video'"
                  class="rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-semibold text-rose-200"
                >
                  Выбрано
                </span>
              </div>
              <p class="mt-1 text-[11px] leading-relaxed text-slate-400">
                Записывает главную сцену, камеры/аватары участников и голоса всех в звонке.
                Переходить по вкладкам панели можно свободно; не сворачивайте окно браузера, чтобы видео не притормаживало.
              </p>
            </button>

            <button
              type="button"
              data-testid="call-record-mode-audio"
              :aria-pressed="selectedRecordMode === 'audio'"
              :class="[
                'w-full rounded-xl border p-3 text-left transition',
                selectedRecordMode === 'audio'
                  ? 'border-rose-400/70 bg-rose-500/15 text-slate-100'
                  : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600',
              ]"
              @click="selectedRecordMode = 'audio'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold">Только аудио</span>
                <span
                  v-if="selectedRecordMode === 'audio'"
                  class="rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-semibold text-rose-200"
                >
                  Выбрано
                </span>
              </div>
              <p class="mt-1 text-[11px] leading-relaxed text-slate-400">
                Лёгкая запись голосов всех участников. Стабильно работает даже при свёрнутом браузере и на длинных сессиях.
              </p>
            </button>

            <p class="text-[11px] text-slate-400">
              {{
                callStore.directDiskSupported
                  ? 'Файл будет сохраняться напрямую на диск в реальном времени.'
                  : 'После остановки записи браузер автоматически скачает готовый файл.'
              }}
            </p>

            <button
              type="button"
              data-testid="call-record-start-btn"
              :disabled="callStore.recordingBusy"
              class="min-h-10 w-full rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-rose-500 disabled:opacity-50"
              @click="handleStartRecording"
            >
              Начать запись
            </button>
          </div>
        </div>

        <!-- Floating Device Selector Popover -->
        <div
          v-if="showDevicePopover"
          data-testid="call-live-devices-popover"
          class="absolute bottom-full left-1/2 z-20 mb-2 w-full max-w-md -translate-x-1/2 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
        >
          <div class="mb-3 flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-200">Устройства ввода</span>
            <button
              type="button"
              class="text-xs text-slate-400 hover:text-slate-100"
              @click="showDevicePopover = false"
            >
              Закрыть
            </button>
          </div>

          <div
            v-if="callStore.audioInputs.length === 0 && callStore.videoInputs.length === 0"
            class="space-y-2 text-xs text-slate-400"
          >
            <p>Список устройств пока недоступен.</p>
            <button
              type="button"
              class="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
              @click="callStore.ensureMediaPermissionsAndDevices()"
            >
              Обновить устройства
            </button>
          </div>

          <div
            v-else
            class="space-y-3"
          >
            <div v-if="callStore.audioInputs.length > 0">
              <label
                for="call-live-audio-select"
                class="block text-xs font-medium text-slate-300"
              >
                Микрофон
              </label>
              <select
                id="call-live-audio-select"
                :value="callStore.selectedAudioDeviceId"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                @change="handleAudioDeviceChange"
              >
                <option value="">
                  Системный по умолчанию
                </option>
                <option
                  v-for="device in callStore.audioInputs"
                  :key="device.deviceId"
                  :value="device.deviceId"
                >
                  {{ device.label }}
                </option>
              </select>
            </div>

            <div v-if="callStore.videoInputs.length > 0">
              <label
                for="call-live-video-select"
                class="block text-xs font-medium text-slate-300"
              >
                Камера
              </label>
              <select
                id="call-live-video-select"
                :value="callStore.selectedVideoDeviceId"
                class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                @change="handleVideoDeviceChange"
              >
                <option value="">
                  Системная по умолчанию
                </option>
                <option
                  v-for="device in callStore.videoInputs"
                  :key="device.deviceId"
                  :value="device.deviceId"
                >
                  {{ device.label }}
                </option>
              </select>
            </div>
          </div>
        </div>

        <!-- Microphone Icon Button -->
        <button
          type="button"
          data-testid="call-toggle-mic-btn"
          :disabled="callStore.mediaBusy"
          :aria-pressed="callStore.micEnabled"
          :aria-label="callStore.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'"
          :title="callStore.micEnabled ? 'Выключить микрофон' : 'Включить микрофон'"
          :class="[
            'flex h-12 w-12 items-center justify-center rounded-full border transition disabled:opacity-50',
            callStore.micEnabled
              ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
              : 'border-rose-500 bg-rose-600 text-white hover:bg-rose-500',
          ]"
          @click="callStore.toggleMic()"
        >
          <svg
            v-if="callStore.micEnabled"
            viewBox="0 0 24 24"
            class="h-5 w-5"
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
            class="h-5 w-5"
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

        <!-- Camera Icon Button -->
        <button
          type="button"
          data-testid="call-toggle-cam-btn"
          :disabled="callStore.mediaBusy"
          :aria-pressed="callStore.cameraEnabled"
          :aria-label="callStore.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'"
          :title="callStore.cameraEnabled ? 'Выключить камеру' : 'Включить камеру'"
          :class="[
            'flex h-12 w-12 items-center justify-center rounded-full border transition disabled:opacity-50',
            callStore.cameraEnabled
              ? 'border-sky-400/70 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700',
          ]"
          @click="callStore.toggleCamera()"
        >
          <svg
            v-if="callStore.cameraEnabled"
            viewBox="0 0 24 24"
            class="h-5 w-5"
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
            class="h-5 w-5"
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

        <!-- Screen Share Icon Button -->
        <button
          v-if="canScreenShare"
          type="button"
          data-testid="call-toggle-screen-btn"
          :disabled="callStore.mediaBusy"
          :aria-pressed="callStore.screenShareEnabled"
          :aria-label="callStore.screenShareEnabled ? 'Остановить демонстрацию экрана' : 'Показать экран'"
          :title="callStore.screenShareEnabled ? 'Остановить демонстрацию экрана' : 'Показать экран'"
          :class="[
            'flex h-12 w-12 items-center justify-center rounded-full border transition disabled:opacity-50',
            callStore.screenShareEnabled
              ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700',
          ]"
          @click="callStore.toggleScreenShare()"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-5 w-5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="3"
              width="20"
              height="14"
              rx="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M8 21h8m-4-4v4m0-12v5m-2.5-2.5L12 9l2.5 2.5"
            />
          </svg>
        </button>

        <!-- Local Recording Icon Button -->
        <button
          v-if="callStore.isRecording"
          type="button"
          data-testid="call-record-stop-btn"
          :disabled="callStore.recordingBusy"
          aria-label="Остановить локальную запись"
          title="Остановить локальную запись"
          class="flex h-12 items-center justify-center gap-2 rounded-full border border-rose-400/80 bg-rose-600/90 px-4 text-xs font-bold tabular-nums text-white shadow-md transition hover:bg-rose-500 disabled:opacity-50"
          @click="handleStopRecording"
        >
          <span class="h-3 w-3 rounded-xs bg-white" />
          <span>{{ formattedRecordingDuration }}</span>
        </button>

        <button
          v-else
          type="button"
          data-testid="call-record-btn"
          :disabled="!callStore.recordingSupported || callStore.recordingBusy"
          :aria-expanded="showRecordPopover"
          :aria-label="callStore.recordingSupported ? 'Локальная запись звонка' : 'Локальная запись не поддерживается в этом браузере'"
          :title="callStore.recordingSupported ? 'Локальная запись звонка' : 'Локальная запись не поддерживается в этом браузере'"
          :class="[
            'flex h-12 w-12 items-center justify-center rounded-full border transition disabled:opacity-40',
            showRecordPopover
              ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-rose-200',
          ]"
          @click="toggleRecordPopover"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-5 w-5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="9"
            />
            <circle
              cx="12"
              cy="12"
              r="4"
              fill="currentColor"
              stroke="none"
            />
          </svg>
        </button>

        <!-- Devices Settings Icon Button -->
        <button
          type="button"
          data-testid="call-devices-btn"
          :aria-expanded="showDevicePopover"
          aria-label="Выбор микрофона и камеры"
          title="Выбор микрофона и камеры"
          :class="[
            'flex h-12 w-12 items-center justify-center rounded-full border transition',
            showDevicePopover
              ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
              : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700',
          ]"
          @click="toggleDevicePopover"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-5 w-5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M1 14h6m2-6h6m2 8h6"
            />
          </svg>
        </button>

        <!-- Leave Call Icon Button -->
        <button
          type="button"
          data-testid="call-leave-btn"
          aria-label="Выйти из звонка"
          title="Выйти из звонка"
          class="flex h-12 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-md transition hover:bg-rose-500"
          @click="handleLeave"
        >
          <svg
            viewBox="0 0 24 24"
            class="h-5 w-5"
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
      </footer>
    </template>
  </section>
</template>
