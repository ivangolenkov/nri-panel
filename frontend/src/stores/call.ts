import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { callApi } from '../services/api';
import {
  type CallRecorderInstance,
  type CallRecorderSceneSnapshot,
  type CallRecordingResult,
  createCallRecorder,
  isCallRecordingSupported,
  type RecordingMode,
  type RecordingStatus,
  type RecordingStorageBackend,
  supportsDirectDiskRecording,
} from '../services/call-recorder';
import {
  type CallConnectionState,
  type CallDeviceInfo,
  type CallParticipantSnapshot,
  createLiveKitSession,
  type LiveKitSession,
  type MediaPermissionState,
  requestMediaPermissionsAndListDevices,
} from '../services/livekit';
import type { ActiveRecorderInfo } from '../types/api';

export type SpotlightReason = 'pinned' | 'screen' | 'speaker' | 'default';

const PRESENCE_HEARTBEAT_MS = 25_000;

function generateClientId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useCallStore = defineStore('call', () => {
  const enabled = ref(false);
  const isActive = ref(false);
  const serverParticipantCount = ref(0);
  const roomName = ref<string | null>(null);
  const pinnedIdentity = ref<string | null>(null);
  const activeRecorders = ref<ActiveRecorderInfo[]>([]);
  const statusLoaded = ref(false);

  const connectionState = ref<CallConnectionState>('idle');
  const participants = shallowRef<CallParticipantSnapshot[]>([]);
  const participantVolumes = ref<Record<string, number>>({});
  const lastSpeakerIdentity = ref<string | null>(null);

  const micEnabled = ref(true);
  const cameraEnabled = ref(false);
  const screenShareEnabled = ref(false);

  const permissionState = ref<MediaPermissionState>('idle');
  const permissionError = ref<string | null>(null);
  const audioInputs = ref<CallDeviceInfo[]>([]);
  const videoInputs = ref<CallDeviceInfo[]>([]);
  const selectedAudioDeviceId = ref('');
  const selectedVideoDeviceId = ref('');

  const audioPlaybackBlocked = ref(false);
  const mutatingPin = ref(false);
  const mediaBusy = ref(false);
  const error = ref<string | null>(null);

  const recordingStatus = ref<RecordingStatus>('idle');
  const recordingMode = ref<RecordingMode>('video');
  const recordingDurationSeconds = ref(0);
  const recordingBytesWritten = ref(0);
  const recordingStorageBackend = ref<RecordingStorageBackend | null>(null);
  const recordingFileName = ref<string | null>(null);
  const recordingError = ref<string | null>(null);
  const lastSavedRecording = ref<CallRecordingResult | null>(null);

  const clientId = generateClientId();
  let session: LiveKitSession | null = null;
  let recorder: CallRecorderInstance | null = null;
  let activeSessionToken: string | null = null;
  let sessionVersion = 0;
  let presenceTimer: ReturnType<typeof setInterval> | null = null;
  let pageHideListener: (() => void) | null = null;
  let beforeUnloadListener: ((event: BeforeUnloadEvent) => void) | null = null;

  const inCall = computed(
    () =>
      connectionState.value === 'connecting' ||
      connectionState.value === 'connected' ||
      connectionState.value === 'reconnecting',
  );

  const isRecording = computed(() => recordingStatus.value === 'recording');
  const recordingBusy = computed(
    () =>
      recordingStatus.value === 'starting' ||
      recordingStatus.value === 'stopping',
  );
  const recordingSupported = computed(() => isCallRecordingSupported());
  const directDiskSupported = computed(() => supportsDirectDiskRecording());

  const localIdentity = computed(
    () => participants.value.find((p) => p.isLocal)?.identity ?? null,
  );

  const otherActiveRecorders = computed(() =>
    activeRecorders.value.filter(
      (item) => !localIdentity.value || item.identity !== localIdentity.value,
    ),
  );

  const hasAnyActiveRecording = computed(
    () => isRecording.value || activeRecorders.value.length > 0,
  );

  const participantCount = computed(() =>
    inCall.value
      ? Math.max(participants.value.length, serverParticipantCount.value)
      : serverParticipantCount.value,
  );

  const activeSpeaker = computed<CallParticipantSnapshot | null>(() => {
    const speaking = participants.value.filter((p) => p.isSpeaking);
    if (speaking.length === 0) {
      return null;
    }
    return speaking.find((p) => !p.isLocal) ?? speaking[0] ?? null;
  });

  const activeScreenShare = computed<CallParticipantSnapshot | null>(
    () =>
      participants.value.find(
        (participant) =>
          participant.screenShareEnabled &&
          participant.screenShareTrack !== null,
      ) ?? null,
  );

  const pinnedParticipant = computed<CallParticipantSnapshot | null>(() => {
    if (!pinnedIdentity.value) {
      return null;
    }
    return (
      participants.value.find((p) => p.identity === pinnedIdentity.value) ??
      null
    );
  });

  const spotlight = computed<{
    participant: CallParticipantSnapshot | null;
    reason: SpotlightReason;
  }>(() => {
    if (pinnedParticipant.value) {
      return { participant: pinnedParticipant.value, reason: 'pinned' };
    }
    if (activeScreenShare.value) {
      return { participant: activeScreenShare.value, reason: 'screen' };
    }
    if (activeSpeaker.value) {
      return { participant: activeSpeaker.value, reason: 'speaker' };
    }
    if (lastSpeakerIdentity.value) {
      const last = participants.value.find(
        (p) => p.identity === lastSpeakerIdentity.value,
      );
      if (last) {
        return { participant: last, reason: 'speaker' };
      }
    }
    const remoteGm = participants.value.find(
      (p) => !p.isLocal && p.role === 'GM',
    );
    const firstRemote = participants.value.find((p) => !p.isLocal);
    const fallback = remoteGm ?? firstRemote ?? participants.value[0] ?? null;
    return { participant: fallback, reason: 'default' };
  });

  function toErrorMessage(err: unknown, fallback: string): string {
    return err instanceof Error && err.message.trim().length > 0
      ? err.message
      : fallback;
  }

  function applyStatus(status: {
    enabled: boolean;
    isActive: boolean;
    participantCount: number;
    roomName: string | null;
    pinnedIdentity: string | null;
    activeRecorders?: ActiveRecorderInfo[];
  }): void {
    enabled.value = Boolean(status.enabled);
    isActive.value = Boolean(status.isActive);
    serverParticipantCount.value =
      typeof status.participantCount === 'number' ? status.participantCount : 0;
    roomName.value = status.roomName ?? null;
    pinnedIdentity.value = status.pinnedIdentity ?? null;
    activeRecorders.value = Array.isArray(status.activeRecorders)
      ? status.activeRecorders
      : [];
    statusLoaded.value = true;
  }

  function buildRecorderScene(): CallRecorderSceneSnapshot {
    return {
      participants: participants.value,
      spotlightParticipant: spotlight.value.participant,
      spotlightReason: spotlight.value.reason,
      participantVolumes: participantVolumes.value,
      roomName: roomName.value,
    };
  }

  function attachBeforeUnloadGuard(): void {
    detachBeforeUnloadGuard();
    if (typeof window === 'undefined') {
      return;
    }
    beforeUnloadListener = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnloadListener);
  }

  function detachBeforeUnloadGuard(): void {
    if (beforeUnloadListener && typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', beforeUnloadListener);
      beforeUnloadListener = null;
    }
  }

  watch(
    [participants, spotlight, participantVolumes, roomName],
    () => {
      if (recorder && recordingStatus.value === 'recording') {
        recorder.updateScene(buildRecorderScene());
      }
    },
    { deep: false },
  );

  function stopPresenceTracking(): void {
    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = null;
    }
    if (pageHideListener && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', pageHideListener);
      pageHideListener = null;
    }
  }

  async function reportPresence(
    token: string,
    nextInCall: boolean,
    nextRecording: boolean = isRecording.value,
  ): Promise<void> {
    if (!token || token.trim().length === 0) {
      return;
    }
    try {
      const status = await callApi.updatePresence(token, {
        inCall: nextInCall,
        clientId,
        isRecording: nextInCall ? nextRecording : false,
      });
      if (activeSessionToken === token) {
        applyStatus(status);
      }
    } catch {
      // Best-effort presence notification; server TTL handles abrupt disconnects
    }
  }

  function startPresenceTracking(token: string): void {
    stopPresenceTracking();
    void reportPresence(token, true, isRecording.value);

    presenceTimer = setInterval(() => {
      if (inCall.value && activeSessionToken === token) {
        void reportPresence(token, true, isRecording.value);
      }
    }, PRESENCE_HEARTBEAT_MS);

    if (typeof window !== 'undefined') {
      pageHideListener = () => {
        if (typeof fetch === 'function') {
          void fetch('/api/call/presence', {
            method: 'POST',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              'X-Access-Token': token,
            },
            body: JSON.stringify({
              inCall: false,
              isRecording: false,
              clientId,
            }),
          }).catch(() => {});
        }
      };
      window.addEventListener('pagehide', pageHideListener);
    }
  }

  async function ensureMediaPermissionsAndDevices(): Promise<void> {
    if (permissionState.value === 'requesting') {
      return;
    }
    permissionState.value = 'requesting';
    permissionError.value = null;

    const result = await requestMediaPermissionsAndListDevices();
    permissionState.value = result.permissionState;
    permissionError.value = result.permissionError;
    audioInputs.value = result.audioInputs;
    videoInputs.value = result.videoInputs;

    if (
      selectedAudioDeviceId.value &&
      !result.audioInputs.some((d) => d.deviceId === selectedAudioDeviceId.value)
    ) {
      selectedAudioDeviceId.value = '';
    }
    if (
      selectedVideoDeviceId.value &&
      !result.videoInputs.some((d) => d.deviceId === selectedVideoDeviceId.value)
    ) {
      selectedVideoDeviceId.value = '';
    }
  }

  async function loadStatus(token: string): Promise<void> {
    if (!token || token.trim().length === 0) {
      return;
    }

    activeSessionToken = token;
    const currentVersion = sessionVersion;

    try {
      const status = await callApi.getStatus(token);
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return;
      }
      applyStatus(status);
    } catch {
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return;
      }
      if (!statusLoaded.value) {
        enabled.value = false;
        isActive.value = false;
        serverParticipantCount.value = 0;
        roomName.value = null;
        pinnedIdentity.value = null;
        activeRecorders.value = [];
      }
    }
  }

  function handleSseCallUpdated(token: string | null): void {
    if (!token) {
      return;
    }
    void loadStatus(token);
  }

  async function joinCall(token: string): Promise<boolean> {
    if (!token || inCall.value) {
      return false;
    }

    activeSessionToken = token;
    const currentVersion = sessionVersion;
    error.value = null;
    connectionState.value = 'connecting';

    try {
      const joinInfo = await callApi.createToken(token);
      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        return false;
      }

      if (session) {
        await session.disconnect().catch(() => {});
        session = null;
      }

      const nextSession = createLiveKitSession({
        onParticipantsChanged: (nextParticipants) => {
          if (currentVersion !== sessionVersion) {
            return;
          }
          participants.value = nextParticipants;
          const speaking = nextParticipants.filter((p) => p.isSpeaking);
          if (speaking.length > 0) {
            const preferred =
              speaking.find((p) => !p.isLocal) ?? speaking[0] ?? null;
            if (preferred) {
              lastSpeakerIdentity.value = preferred.identity;
            }
          }
        },
        onLocalMediaChanged: (state) => {
          if (currentVersion !== sessionVersion) {
            return;
          }
          micEnabled.value = state.micEnabled;
          cameraEnabled.value = state.cameraEnabled;
          screenShareEnabled.value = state.screenShareEnabled;
        },
        onConnectionStateChanged: (nextState) => {
          if (currentVersion !== sessionVersion) {
            return;
          }
          connectionState.value = nextState;
        },
        onAudioPlaybackBlocked: (blocked) => {
          if (currentVersion !== sessionVersion) {
            return;
          }
          audioPlaybackBlocked.value = blocked;
        },
        onDisconnected: () => {
          if (currentVersion !== sessionVersion) {
            return;
          }
          if (recorder) {
            void stopRecording();
          }
          stopPresenceTracking();
          if (activeSessionToken) {
            void reportPresence(activeSessionToken, false, false);
          }
          session = null;
          connectionState.value = 'idle';
          participants.value = [];
          lastSpeakerIdentity.value = null;
          screenShareEnabled.value = false;
          audioPlaybackBlocked.value = false;
        },
      });

      session = nextSession;

      await nextSession.connect({
        url: joinInfo.url,
        token: joinInfo.token,
        micEnabled: micEnabled.value,
        cameraEnabled: cameraEnabled.value,
        ...(selectedAudioDeviceId.value
          ? { audioDeviceId: selectedAudioDeviceId.value }
          : {}),
        ...(selectedVideoDeviceId.value
          ? { videoDeviceId: selectedVideoDeviceId.value }
          : {}),
      });

      if (currentVersion !== sessionVersion || activeSessionToken !== token) {
        await nextSession.disconnect().catch(() => {});
        return false;
      }

      roomName.value = joinInfo.roomName;
      startPresenceTracking(token);
      if (permissionState.value !== 'granted') {
        void ensureMediaPermissionsAndDevices();
      }
      return true;
    } catch (err: unknown) {
      if (currentVersion === sessionVersion) {
        stopPresenceTracking();
        session = null;
        connectionState.value = 'error';
        error.value = toErrorMessage(
          err,
          'Не удалось подключиться к звонку. Проверьте доступ к микрофону и HTTPS.',
        );
      }
      return false;
    }
  }

  async function startRecording(mode: RecordingMode): Promise<boolean> {
    if (!inCall.value || recordingStatus.value !== 'idle') {
      return false;
    }

    const currentVersion = sessionVersion;
    recordingMode.value = mode;
    recordingStatus.value = 'starting';
    recordingError.value = null;
    lastSavedRecording.value = null;
    recordingDurationSeconds.value = 0;
    recordingBytesWritten.value = 0;
    recordingFileName.value = null;
    recordingStorageBackend.value = null;

    const nextRecorder = createCallRecorder({
      onProgress: (progress) => {
        if (currentVersion !== sessionVersion || recorder !== nextRecorder) {
          return;
        }
        recordingDurationSeconds.value = progress.durationSeconds;
        recordingBytesWritten.value = progress.bytesWritten;
        recordingStorageBackend.value = progress.storageBackend;
        recordingFileName.value = progress.fileName;
      },
      onError: (message) => {
        if (currentVersion !== sessionVersion || recorder !== nextRecorder) {
          return;
        }
        recordingError.value = message;
      },
    });

    recorder = nextRecorder;

    try {
      const started = await nextRecorder.start(mode, buildRecorderScene());
      if (currentVersion !== sessionVersion || !inCall.value) {
        if (recorder === nextRecorder) {
          recorder = null;
        }
        await nextRecorder.stop().catch(() => {});
        if (currentVersion === sessionVersion) {
          recordingStatus.value = 'idle';
        }
        return false;
      }

      if (!started.started) {
        if (recorder === nextRecorder) {
          recorder = null;
        }
        recordingStatus.value = 'idle';
        return false;
      }

      recordingStatus.value = 'recording';
      recordingFileName.value = started.fileName ?? null;
      recordingStorageBackend.value = started.storageBackend ?? null;
      attachBeforeUnloadGuard();

      if (activeSessionToken) {
        void reportPresence(activeSessionToken, true, true);
      }
      return true;
    } catch (err: unknown) {
      if (recorder === nextRecorder) {
        recorder = null;
      }
      if (currentVersion === sessionVersion) {
        recordingStatus.value = 'idle';
        recordingError.value = toErrorMessage(
          err,
          'Не удалось начать локальную запись звонка.',
        );
      }
      return false;
    }
  }

  async function stopRecording(): Promise<CallRecordingResult | null> {
    const activeRec = recorder;
    if (
      !activeRec ||
      recordingStatus.value === 'idle' ||
      recordingStatus.value === 'stopping'
    ) {
      return null;
    }

    recorder = null;
    recordingStatus.value = 'stopping';
    detachBeforeUnloadGuard();

    try {
      const saved = await activeRec.stop();
      if (saved) {
        lastSavedRecording.value = saved;
      }
      return saved;
    } catch (err: unknown) {
      recordingError.value = toErrorMessage(
        err,
        'Не удалось корректно завершить сохранение записи.',
      );
      return null;
    } finally {
      recordingStatus.value = 'idle';
      recordingDurationSeconds.value = 0;
      recordingBytesWritten.value = 0;
      recordingFileName.value = null;
      recordingStorageBackend.value = null;

      if (inCall.value && activeSessionToken) {
        void reportPresence(activeSessionToken, true, false);
      }
    }
  }

  function clearRecordingError(): void {
    recordingError.value = null;
  }

  function clearLastSavedRecording(): void {
    lastSavedRecording.value = null;
  }

  async function leaveCall(): Promise<void> {
    if (recorder) {
      await stopRecording();
    }

    const tokenToNotify = activeSessionToken;
    const wasInCall = inCall.value || session !== null;
    stopPresenceTracking();

    const current = session;
    session = null;
    connectionState.value = 'idle';
    participants.value = [];
    lastSpeakerIdentity.value = null;
    screenShareEnabled.value = false;
    audioPlaybackBlocked.value = false;
    error.value = null;

    if (current) {
      await current.disconnect().catch(() => {});
    }

    if (wasInCall && tokenToNotify) {
      await reportPresence(tokenToNotify, false, false);
    }
  }

  async function toggleMic(): Promise<void> {
    if (!inCall.value || !session) {
      micEnabled.value = !micEnabled.value;
      return;
    }
    if (mediaBusy.value) {
      return;
    }
    mediaBusy.value = true;
    error.value = null;
    try {
      micEnabled.value = await session.setMicrophoneEnabled(!micEnabled.value);
    } catch (err: unknown) {
      error.value = toErrorMessage(err, 'Не удалось переключить микрофон');
    } finally {
      mediaBusy.value = false;
    }
  }

  async function toggleCamera(): Promise<void> {
    if (!inCall.value || !session) {
      cameraEnabled.value = !cameraEnabled.value;
      return;
    }
    if (mediaBusy.value) {
      return;
    }
    mediaBusy.value = true;
    error.value = null;
    try {
      cameraEnabled.value = await session.setCameraEnabled(!cameraEnabled.value);
    } catch (err: unknown) {
      error.value = toErrorMessage(err, 'Не удалось переключить камеру');
    } finally {
      mediaBusy.value = false;
    }
  }

  async function toggleScreenShare(): Promise<void> {
    if (!inCall.value || !session || mediaBusy.value) {
      return;
    }
    mediaBusy.value = true;
    error.value = null;
    try {
      screenShareEnabled.value = await session.setScreenShareEnabled(
        !screenShareEnabled.value,
      );
    } catch (err: unknown) {
      error.value = toErrorMessage(
        err,
        'Не удалось переключить демонстрацию экрана',
      );
    } finally {
      mediaBusy.value = false;
    }
  }

  async function selectAudioDevice(deviceId: string): Promise<void> {
    selectedAudioDeviceId.value = deviceId;
    if (inCall.value && session && deviceId) {
      try {
        await session.switchAudioInput(deviceId);
      } catch (err: unknown) {
        error.value = toErrorMessage(err, 'Не удалось переключить микрофон');
      }
    }
  }

  async function selectVideoDevice(deviceId: string): Promise<void> {
    selectedVideoDeviceId.value = deviceId;
    if (inCall.value && session && deviceId) {
      try {
        await session.switchVideoInput(deviceId);
      } catch (err: unknown) {
        error.value = toErrorMessage(err, 'Не удалось переключить камеру');
      }
    }
  }

  async function unlockAudio(): Promise<void> {
    if (!session) {
      return;
    }
    try {
      await session.startAudio();
    } catch (err: unknown) {
      error.value = toErrorMessage(err, 'Не удалось включить воспроизведение звука');
    }
  }

  function getParticipantVolume(identity: string): number {
    return participantVolumes.value[identity] ?? 1;
  }

  function setParticipantVolume(identity: string, volume: number): void {
    const clamped = Math.min(1, Math.max(0, volume));
    participantVolumes.value = {
      ...participantVolumes.value,
      [identity]: clamped,
    };
  }

  async function pinParticipant(
    token: string,
    identity: string | null,
  ): Promise<boolean> {
    if (!token || mutatingPin.value) {
      return false;
    }
    mutatingPin.value = true;
    error.value = null;
    try {
      const updated = await callApi.updatePinnedParticipant(token, identity);
      applyStatus(updated);
      return true;
    } catch (err: unknown) {
      error.value = toErrorMessage(err, 'Не удалось закрепить участника');
      return false;
    } finally {
      mutatingPin.value = false;
    }
  }

  function clearError(): void {
    error.value = null;
  }

  async function reset(): Promise<void> {
    const tokenToNotify = activeSessionToken;
    const wasInCall = inCall.value || session !== null;
    const activeRec = recorder;
    recorder = null;

    sessionVersion += 1;
    activeSessionToken = null;
    stopPresenceTracking();
    detachBeforeUnloadGuard();

    const current = session;
    session = null;

    enabled.value = false;
    isActive.value = false;
    serverParticipantCount.value = 0;
    roomName.value = null;
    pinnedIdentity.value = null;
    activeRecorders.value = [];
    statusLoaded.value = false;
    connectionState.value = 'idle';
    participants.value = [];
    participantVolumes.value = {};
    lastSpeakerIdentity.value = null;
    micEnabled.value = true;
    cameraEnabled.value = false;
    screenShareEnabled.value = false;
    permissionState.value = 'idle';
    permissionError.value = null;
    audioInputs.value = [];
    videoInputs.value = [];
    selectedAudioDeviceId.value = '';
    selectedVideoDeviceId.value = '';
    audioPlaybackBlocked.value = false;
    mutatingPin.value = false;
    mediaBusy.value = false;
    error.value = null;
    recordingStatus.value = 'idle';
    recordingMode.value = 'video';
    recordingDurationSeconds.value = 0;
    recordingBytesWritten.value = 0;
    recordingStorageBackend.value = null;
    recordingFileName.value = null;
    recordingError.value = null;
    lastSavedRecording.value = null;

    if (activeRec) {
      await activeRec.stop().catch(() => {});
    }
    if (current) {
      await current.disconnect().catch(() => {});
    }
    if (wasInCall && tokenToNotify) {
      void callApi
        .updatePresence(tokenToNotify, {
          inCall: false,
          isRecording: false,
          clientId,
        })
        .catch(() => {});
    }
  }

  return {
    enabled,
    isActive,
    roomName,
    pinnedIdentity,
    activeRecorders,
    statusLoaded,
    connectionState,
    participants,
    participantVolumes,
    micEnabled,
    cameraEnabled,
    screenShareEnabled,
    permissionState,
    permissionError,
    audioInputs,
    videoInputs,
    selectedAudioDeviceId,
    selectedVideoDeviceId,
    audioPlaybackBlocked,
    mutatingPin,
    mediaBusy,
    error,
    recordingStatus,
    recordingMode,
    recordingDurationSeconds,
    recordingBytesWritten,
    recordingStorageBackend,
    recordingFileName,
    recordingError,
    lastSavedRecording,
    inCall,
    isRecording,
    recordingBusy,
    recordingSupported,
    directDiskSupported,
    otherActiveRecorders,
    hasAnyActiveRecording,
    participantCount,
    activeSpeaker,
    activeScreenShare,
    pinnedParticipant,
    spotlight,
    loadStatus,
    handleSseCallUpdated,
    ensureMediaPermissionsAndDevices,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    selectAudioDevice,
    selectVideoDevice,
    unlockAudio,
    getParticipantVolume,
    setParticipantVolume,
    pinParticipant,
    startRecording,
    stopRecording,
    clearRecordingError,
    clearLastSavedRecording,
    clearError,
    reset,
  };
});
