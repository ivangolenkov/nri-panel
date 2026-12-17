import type {
  ConnectionState,
  Participant,
  RemoteAudioTrack,
  Room,
  Track,
} from 'livekit-client';
import { markRaw } from 'vue';
import type { CallParticipantMetadata, UserRole } from '../types/api';

type LiveKitModule = typeof import('livekit-client');

let liveKitModulePromise: Promise<LiveKitModule> | null = null;

function loadLiveKit(): Promise<LiveKitModule> {
  if (!liveKitModulePromise) {
    liveKitModulePromise = import('livekit-client');
  }
  return liveKitModulePromise;
}

export type CallConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type MediaPermissionState =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface CallDeviceInfo {
  deviceId: string;
  label: string;
}

export interface MediaDevicesDiscoveryResult {
  permissionState: MediaPermissionState;
  audioInputs: CallDeviceInfo[];
  videoInputs: CallDeviceInfo[];
  permissionError: string | null;
}

export interface CallParticipantSnapshot {
  identity: string;
  name: string;
  role: UserRole;
  characterId: string | null;
  avatarUrl: string | null;
  isLocal: boolean;
  isSpeaking: boolean;
  micEnabled: boolean;
  cameraEnabled: boolean;
  screenShareEnabled: boolean;
  cameraTrack: Track | null;
  screenShareTrack: Track | null;
  audioTrack: RemoteAudioTrack | null;
  localAudioTrack?: Track | null;
  screenShareAudioTrack?: Track | null;
}

export interface LiveKitConnectOptions {
  url: string;
  token: string;
  micEnabled: boolean;
  cameraEnabled: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
}

export interface LiveKitSessionCallbacks {
  onParticipantsChanged: (participants: CallParticipantSnapshot[]) => void;
  onLocalMediaChanged: (state: {
    micEnabled: boolean;
    cameraEnabled: boolean;
    screenShareEnabled: boolean;
  }) => void;
  onConnectionStateChanged: (state: CallConnectionState) => void;
  onAudioPlaybackBlocked: (blocked: boolean) => void;
  onDisconnected: () => void;
}

export interface LiveKitSession {
  connect(options: LiveKitConnectOptions): Promise<void>;
  disconnect(): Promise<void>;
  setMicrophoneEnabled(enabled: boolean): Promise<boolean>;
  setCameraEnabled(enabled: boolean): Promise<boolean>;
  setScreenShareEnabled(enabled: boolean): Promise<boolean>;
  switchAudioInput(deviceId: string): Promise<void>;
  switchVideoInput(deviceId: string): Promise<void>;
  startAudio(): Promise<void>;
}

export type LiveKitSessionFactory = (
  callbacks: LiveKitSessionCallbacks,
) => LiveKitSession;

function parseParticipantMetadata(raw: string | undefined): CallParticipantMetadata {
  if (!raw) {
    return { role: 'PLAYER', characterId: null, avatarUrl: null };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { role: 'PLAYER', characterId: null, avatarUrl: null };
    }
    const candidate = parsed as {
      role?: unknown;
      characterId?: unknown;
      avatarUrl?: unknown;
    };
    return {
      role: candidate.role === 'GM' ? 'GM' : 'PLAYER',
      characterId:
        typeof candidate.characterId === 'string' ? candidate.characterId : null,
      avatarUrl:
        typeof candidate.avatarUrl === 'string' && candidate.avatarUrl.length > 0
          ? candidate.avatarUrl
          : null,
    };
  } catch {
    return { role: 'PLAYER', characterId: null, avatarUrl: null };
  }
}

function mapParticipant(
  lk: LiveKitModule,
  participant: Participant,
  isLocal: boolean,
  activeSpeakerIds: Set<string>,
): CallParticipantSnapshot {
  const metadata = parseParticipantMetadata(participant.metadata);
  const micPub = participant.getTrackPublication(lk.Track.Source.Microphone);
  const camPub = participant.getTrackPublication(lk.Track.Source.Camera);
  const screenPub = participant.getTrackPublication(lk.Track.Source.ScreenShare);
  const screenAudioPub = participant.getTrackPublication(
    lk.Track.Source.ScreenShareAudio,
  );

  const micEnabled = Boolean(micPub && !micPub.isMuted);
  const cameraTrack =
    camPub && !camPub.isMuted && camPub.track ? markRaw(camPub.track) : null;
  const screenShareTrack =
    screenPub && !screenPub.isMuted && screenPub.track
      ? markRaw(screenPub.track)
      : null;
  const audioTrack =
    !isLocal && micPub && !micPub.isMuted && micPub.track
      ? markRaw(micPub.track as RemoteAudioTrack)
      : null;
  const localAudioTrack =
    isLocal && micPub && !micPub.isMuted && micPub.track
      ? markRaw(micPub.track)
      : null;
  const screenShareAudioTrack =
    screenAudioPub && !screenAudioPub.isMuted && screenAudioPub.track
      ? markRaw(screenAudioPub.track)
      : null;

  return {
    identity: participant.identity,
    name:
      participant.name && participant.name.trim().length > 0
        ? participant.name
        : metadata.role === 'GM'
          ? 'Гейммастер'
          : participant.identity,
    role: metadata.role,
    characterId: metadata.characterId,
    avatarUrl: metadata.avatarUrl,
    isLocal,
    isSpeaking:
      participant.isSpeaking || activeSpeakerIds.has(participant.identity),
    micEnabled,
    cameraEnabled: Boolean(cameraTrack),
    screenShareEnabled: Boolean(screenShareTrack),
    cameraTrack,
    screenShareTrack,
    audioTrack,
    localAudioTrack,
    screenShareAudioTrack,
  };
}

function mapConnectionState(
  lk: LiveKitModule,
  state: ConnectionState,
): CallConnectionState {
  switch (state) {
    case lk.ConnectionState.Connected:
      return 'connected';
    case lk.ConnectionState.Connecting:
      return 'connecting';
    case lk.ConnectionState.Reconnecting:
    case lk.ConnectionState.SignalReconnecting:
      return 'reconnecting';
    case lk.ConnectionState.Disconnected:
    default:
      return 'idle';
  }
}

function createDefaultLiveKitSession(
  callbacks: LiveKitSessionCallbacks,
): LiveKitSession {
  let room: Room | null = null;
  let lkModule: LiveKitModule | null = null;
  let activeSpeakerIds = new Set<string>();
  let disconnectedNotified = false;

  const emitSnapshot = (): void => {
    if (!room || !lkModule) {
      callbacks.onParticipantsChanged([]);
      return;
    }

    const lk = lkModule;
    const local = mapParticipant(lk, room.localParticipant, true, activeSpeakerIds);
    const remotes = Array.from(room.remoteParticipants.values())
      .map((participant) =>
        mapParticipant(lk, participant, false, activeSpeakerIds),
      )
      .sort((a, b) => {
        if (a.role !== b.role) {
          return a.role === 'GM' ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'ru');
      });

    callbacks.onParticipantsChanged([local, ...remotes]);
    callbacks.onLocalMediaChanged({
      micEnabled: local.micEnabled,
      cameraEnabled: local.cameraEnabled,
      screenShareEnabled: local.screenShareEnabled,
    });
  };

  const attachRoomListeners = (lk: LiveKitModule, instance: Room): void => {
    const refreshEvents = [
      lk.RoomEvent.ParticipantConnected,
      lk.RoomEvent.ParticipantDisconnected,
      lk.RoomEvent.ParticipantMetadataChanged,
      lk.RoomEvent.ParticipantNameChanged,
      lk.RoomEvent.TrackSubscribed,
      lk.RoomEvent.TrackUnsubscribed,
      lk.RoomEvent.TrackPublished,
      lk.RoomEvent.TrackUnpublished,
      lk.RoomEvent.TrackMuted,
      lk.RoomEvent.TrackUnmuted,
      lk.RoomEvent.LocalTrackPublished,
      lk.RoomEvent.LocalTrackUnpublished,
    ];

    for (const eventName of refreshEvents) {
      instance.on(eventName, () => {
        emitSnapshot();
      });
    }

    instance.on(lk.RoomEvent.ActiveSpeakersChanged, (speakers) => {
      activeSpeakerIds = new Set(speakers.map((speaker) => speaker.identity));
      emitSnapshot();
    });

    instance.on(lk.RoomEvent.ConnectionStateChanged, (nextState) => {
      callbacks.onConnectionStateChanged(mapConnectionState(lk, nextState));
    });

    instance.on(lk.RoomEvent.AudioPlaybackStatusChanged, () => {
      callbacks.onAudioPlaybackBlocked(!instance.canPlaybackAudio);
    });

    instance.on(lk.RoomEvent.Disconnected, () => {
      if (!disconnectedNotified) {
        disconnectedNotified = true;
        activeSpeakerIds = new Set();
        callbacks.onParticipantsChanged([]);
        callbacks.onDisconnected();
      }
    });
  };

  return {
    async connect(options: LiveKitConnectOptions): Promise<void> {
      disconnectedNotified = false;
      callbacks.onConnectionStateChanged('connecting');

      const lk = await loadLiveKit();
      lkModule = lk;

      const instance = new lk.Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: {
          autoGainControl: true,
          echoCancellation: true,
          noiseSuppression: true,
          ...(options.audioDeviceId ? { deviceId: options.audioDeviceId } : {}),
        },
        videoCaptureDefaults: {
          resolution: lk.VideoPresets.h540.resolution,
          ...(options.videoDeviceId ? { deviceId: options.videoDeviceId } : {}),
        },
      });

      room = instance;
      attachRoomListeners(lk, instance);

      try {
        await instance.connect(options.url, options.token);

        if (options.micEnabled) {
          await instance.localParticipant.setMicrophoneEnabled(
            true,
            options.audioDeviceId
              ? { deviceId: options.audioDeviceId }
              : undefined,
          );
        }

        if (options.cameraEnabled) {
          await instance.localParticipant.setCameraEnabled(
            true,
            options.videoDeviceId
              ? { deviceId: options.videoDeviceId }
              : undefined,
          );
        }

        callbacks.onAudioPlaybackBlocked(!instance.canPlaybackAudio);
        callbacks.onConnectionStateChanged('connected');
        emitSnapshot();
      } catch (err) {
        await instance.disconnect().catch(() => {});
        if (room === instance) {
          room = null;
        }
        throw err;
      }
    },

    async disconnect(): Promise<void> {
      const current = room;
      room = null;
      activeSpeakerIds = new Set();
      if (current) {
        disconnectedNotified = true;
        await current.disconnect().catch(() => {});
      }
      callbacks.onParticipantsChanged([]);
      callbacks.onAudioPlaybackBlocked(false);
    },

    async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
      if (!room) {
        return false;
      }
      await room.localParticipant.setMicrophoneEnabled(enabled);
      emitSnapshot();
      return room.localParticipant.isMicrophoneEnabled;
    },

    async setCameraEnabled(enabled: boolean): Promise<boolean> {
      if (!room) {
        return false;
      }
      await room.localParticipant.setCameraEnabled(enabled);
      emitSnapshot();
      return room.localParticipant.isCameraEnabled;
    },

    async setScreenShareEnabled(enabled: boolean): Promise<boolean> {
      if (!room) {
        return false;
      }
      await room.localParticipant.setScreenShareEnabled(enabled);
      emitSnapshot();
      return room.localParticipant.isScreenShareEnabled;
    },

    async switchAudioInput(deviceId: string): Promise<void> {
      if (!room || !deviceId) {
        return;
      }
      await room.switchActiveDevice('audioinput', deviceId);
    },

    async switchVideoInput(deviceId: string): Promise<void> {
      if (!room || !deviceId) {
        return;
      }
      await room.switchActiveDevice('videoinput', deviceId);
    },

    async startAudio(): Promise<void> {
      if (!room) {
        return;
      }
      await room.startAudio();
      callbacks.onAudioPlaybackBlocked(!room.canPlaybackAudio);
    },
  };
}

let sessionFactory: LiveKitSessionFactory = createDefaultLiveKitSession;

export function createLiveKitSession(
  callbacks: LiveKitSessionCallbacks,
): LiveKitSession {
  return sessionFactory(callbacks);
}

/**
 * Allows Vitest UI tests to inject a deterministic in-memory LiveKit session
 * implementation without mocking module graphs.
 */
export function setLiveKitSessionFactory(
  factory: LiveKitSessionFactory | null,
): void {
  sessionFactory = factory ?? createDefaultLiveKitSession;
}

function extractLabeledDevices(
  devices: MediaDeviceInfo[],
  kind: 'audioinput' | 'videoinput',
): CallDeviceInfo[] {
  const seen = new Set<string>();
  const result: CallDeviceInfo[] = [];

  for (const device of devices) {
    if (device.kind !== kind) {
      continue;
    }
    const id = device.deviceId?.trim() ?? '';
    const label = device.label?.trim() ?? '';
    if (!id || !label || seen.has(id)) {
      continue;
    }
    seen.add(id);
    result.push({ deviceId: id, label });
  }

  return result;
}

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) {
    return;
  }
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = (err as { name?: unknown }).name;
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'SecurityError'
  );
}

/**
 * Requests browser microphone/camera permissions BEFORE enumerating devices so
 * real device labels (instead of blank browser placeholders) are available.
 */
export async function requestMediaPermissionsAndListDevices(): Promise<MediaDevicesDiscoveryResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return {
      permissionState: 'unsupported',
      audioInputs: [],
      videoInputs: [],
      permissionError:
        'Доступ к микрофону и камере недоступен в этом браузере или по незащищённому HTTP.',
    };
  }

  const initialDevices = await navigator.mediaDevices
    .enumerateDevices()
    .catch(() => [] as MediaDeviceInfo[]);

  const initialAudio = extractLabeledDevices(initialDevices, 'audioinput');
  const initialVideo = extractLabeledDevices(initialDevices, 'videoinput');

  // If browser already exposes real labels, permissions were already granted earlier
  if (initialAudio.length > 0 || initialVideo.length > 0) {
    return {
      permissionState: 'granted',
      audioInputs: initialAudio,
      videoInputs: initialVideo,
      permissionError: null,
    };
  }

  if (typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return {
      permissionState: 'unsupported',
      audioInputs: [],
      videoInputs: [],
      permissionError:
        'Браузер не поддерживает запрос доступа к микрофону и камере (проверьте HTTPS).',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: true,
    });
  } catch (videoAudioErr: unknown) {
    if (isPermissionDeniedError(videoAudioErr)) {
      return {
        permissionState: 'denied',
        audioInputs: [],
        videoInputs: [],
        permissionError:
          'Доступ к микрофону и камере отклонён. Разрешите доступ в настройках браузера и повторите.',
      };
    }

    // Fallback to audio-only when no webcam is attached or video capture fails
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (audioErr: unknown) {
      if (isPermissionDeniedError(audioErr)) {
        return {
          permissionState: 'denied',
          audioInputs: [],
          videoInputs: [],
          permissionError:
            'Доступ к микрофону отклонён. Разрешите доступ в браузере и повторите.',
        };
      }
      return {
        permissionState: 'denied',
        audioInputs: [],
        videoInputs: [],
        permissionError:
          'Не удалось получить доступ к микрофону или камере. Проверьте подключение устройств.',
      };
    }
  } finally {
    stopMediaStream(stream);
  }

  const unlockedDevices = await navigator.mediaDevices
    .enumerateDevices()
    .catch(() => [] as MediaDeviceInfo[]);

  return {
    permissionState: 'granted',
    audioInputs: extractLabeledDevices(unlockedDevices, 'audioinput'),
    videoInputs: extractLabeledDevices(unlockedDevices, 'videoinput'),
    permissionError: null,
  };
}
