import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/vue';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import App from '../App.vue';
import { createAppRouter } from '../router';
import {
  type CallRecorderCallbacks,
  type CallRecorderInstance,
  type CallRecorderSceneSnapshot,
  type CallRecordingResult,
  type RecordingMode,
  setCallRecorderFactory,
} from '../services/call-recorder';
import {
  type CallParticipantSnapshot,
  type LiveKitConnectOptions,
  type LiveKitSession,
  type LiveKitSessionCallbacks,
  setLiveKitSessionFactory,
} from '../services/livekit';
import type {
  CallStatus,
  CallTokenResponse,
  Character,
  GmCharacter,
  SseEvent,
} from '../types/api';

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly url: string;
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;

  constructor(url: string | URL) {
    this.url = String(url);
    MockEventSource.instances.push(this);
  }

  close(): void {}

  emitMessage(payload: SseEvent): void {
    this.onmessage?.(
      new MessageEvent<string>('message', { data: JSON.stringify(payload) }),
    );
  }
}

interface FakeSessionController {
  session: LiveKitSession;
  callbacks: LiveKitSessionCallbacks;
  connectCalls: LiveKitConnectOptions[];
  disconnectCalls: number;
  micCalls: boolean[];
  camCalls: boolean[];
  emitParticipants: (participants: CallParticipantSnapshot[]) => void;
}

function createFakeSessionController(
  callbacks: LiveKitSessionCallbacks,
): FakeSessionController {
  let micState = true;
  let camState = false;
  let screenState = false;
  let currentParticipants: CallParticipantSnapshot[] = [];

  const controller: FakeSessionController = {
    callbacks,
    connectCalls: [],
    disconnectCalls: 0,
    micCalls: [],
    camCalls: [],
    emitParticipants(participants: CallParticipantSnapshot[]) {
      currentParticipants = participants;
      callbacks.onParticipantsChanged(participants);
    },
    session: {
      async connect(options: LiveKitConnectOptions): Promise<void> {
        controller.connectCalls.push(options);
        micState = options.micEnabled;
        camState = options.cameraEnabled;
        callbacks.onConnectionStateChanged('connected');
        callbacks.onLocalMediaChanged({
          micEnabled: micState,
          cameraEnabled: camState,
          screenShareEnabled: screenState,
        });
        currentParticipants = [
          {
            identity: 'player:char-1',
            name: 'Эльвира',
            role: 'PLAYER',
            characterId: 'char-1',
            avatarUrl: null,
            isLocal: true,
            isSpeaking: false,
            micEnabled: micState,
            cameraEnabled: camState,
            screenShareEnabled: false,
            cameraTrack: null,
            screenShareTrack: null,
            audioTrack: null,
          },
          {
            identity: 'gm',
            name: 'Гейммастер',
            role: 'GM',
            characterId: null,
            avatarUrl: null,
            isLocal: false,
            isSpeaking: true,
            micEnabled: true,
            cameraEnabled: false,
            screenShareEnabled: false,
            cameraTrack: null,
            screenShareTrack: null,
            audioTrack: null,
          },
          {
            identity: 'player:char-2',
            name: 'Торин',
            role: 'PLAYER',
            characterId: 'char-2',
            avatarUrl: null,
            isLocal: false,
            isSpeaking: false,
            micEnabled: false,
            cameraEnabled: false,
            screenShareEnabled: false,
            cameraTrack: null,
            screenShareTrack: null,
            audioTrack: null,
          },
        ];
        callbacks.onParticipantsChanged(currentParticipants);
      },
      async disconnect(): Promise<void> {
        controller.disconnectCalls += 1;
        callbacks.onParticipantsChanged([]);
      },
      async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
        controller.micCalls.push(enabled);
        micState = enabled;
        currentParticipants = currentParticipants.map((p) =>
          p.isLocal ? { ...p, micEnabled: micState } : p,
        );
        callbacks.onLocalMediaChanged({
          micEnabled: micState,
          cameraEnabled: camState,
          screenShareEnabled: screenState,
        });
        callbacks.onParticipantsChanged(currentParticipants);
        return micState;
      },
      async setCameraEnabled(enabled: boolean): Promise<boolean> {
        controller.camCalls.push(enabled);
        camState = enabled;
        currentParticipants = currentParticipants.map((p) =>
          p.isLocal ? { ...p, cameraEnabled: camState } : p,
        );
        callbacks.onLocalMediaChanged({
          micEnabled: micState,
          cameraEnabled: camState,
          screenShareEnabled: screenState,
        });
        callbacks.onParticipantsChanged(currentParticipants);
        return camState;
      },
      async setScreenShareEnabled(enabled: boolean): Promise<boolean> {
        screenState = enabled;
        callbacks.onLocalMediaChanged({
          micEnabled: micState,
          cameraEnabled: camState,
          screenShareEnabled: screenState,
        });
        return screenState;
      },
      async switchAudioInput(): Promise<void> {},
      async switchVideoInput(): Promise<void> {},
      async startAudio(): Promise<void> {
        callbacks.onAudioPlaybackBlocked(false);
      },
    },
  };

  return controller;
}

function makeCharacter(): Character {
  return {
    id: 'char-1',
    name: 'Эльвира',
    avatarUrl: null,
    level: 3,
    strength: 2,
    agility: 4,
    magic: 1,
    unspentStatPoints: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    skills: [],
    spells: [],
    statusEffects: [],
    inventory: [],
    notes: [],
    playerNotes: [],
  };
}

function makeGmCharacter(): GmCharacter {
  return {
    ...makeCharacter(),
    accessToken: 'player-token-1',
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function mountRoute(path: string) {
  const pinia = createPinia();
  const router = createAppRouter(createMemoryHistory());

  await router.push(path);
  await router.isReady();

  return render(App, {
    global: {
      plugins: [pinia, router],
    },
  });
}

function stubMediaDevicesWithPermissionFlow() {
  let permissionGranted = false;
  const stopTrack = vi.fn();

  const getUserMedia = vi.fn().mockImplementation(async () => {
    permissionGranted = true;
    return {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;
  });

  const enumerateDevices = vi.fn().mockImplementation(async () => {
    if (!permissionGranted) {
      // Browser hides real labels before permission is granted
      return [
        { deviceId: '', kind: 'audioinput', label: '', groupId: '' },
        { deviceId: '', kind: 'videoinput', label: '', groupId: '' },
      ] as MediaDeviceInfo[];
    }
    return [
      {
        deviceId: 'mic-macbook',
        kind: 'audioinput',
        label: 'MacBook Pro Microphone',
        groupId: 'g1',
      },
      {
        deviceId: 'cam-facetime',
        kind: 'videoinput',
        label: 'FaceTime HD Camera',
        groupId: 'g2',
      },
    ] as MediaDeviceInfo[];
  });

  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia,
      enumerateDevices,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });

  return { getUserMedia, enumerateDevices, stopTrack };
}

describe('Full-screen Call Tab, Device Permissions & GM Pin (TASK-19 / TASK-20)', () => {
  beforeEach(() => {
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);
    setLiveKitSessionFactory(null);
    setCallRecorderFactory(null);
  });

  afterEach(() => {
    setLiveKitSessionFactory(null);
    setCallRecorderFactory(null);
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hides the Call tab completely when LiveKit is disabled on the server', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url === '/api/me' && method === 'GET') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (url === '/api/party' || url === '/api/quests') {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/call/status' && method === 'GET') {
          const disabled: CallStatus = {
            enabled: false,
            isActive: false,
            participantCount: 0,
            roomName: null,
            pinnedIdentity: null,
            activeRecorders: [],
          };
          return Promise.resolve(jsonResponse(disabled));
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });

    vi.stubGlobal('fetch', fetchMock);
    await mountRoute('/c/player-token-1');

    await screen.findByText('Эльвира');
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([url]) => String(url) === '/api/call/status'),
      ).toBe(true);
    });

    expect(screen.queryByTestId('player-tab-call')).toBeNull();
  });

  it('requests media permissions before listing real devices, shows active speaker spotlight, muted mic icons, persists call across tabs, and disconnects on ACCESS_REVOKED', async () => {
    const mediaStub = stubMediaDevicesWithPermissionFlow();

    let callStatus: CallStatus = {
      enabled: true,
      isActive: false,
      participantCount: 0,
      roomName: 'nri-panel',
      pinnedIdentity: null,
      activeRecorders: [],
    };

    const controllers: FakeSessionController[] = [];
    setLiveKitSessionFactory((callbacks) => {
      const controller = createFakeSessionController(callbacks);
      controllers.push(controller);
      return controller.session;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/me' && method === 'GET') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (
          url === '/api/party' ||
          url === '/api/quests' ||
          url === '/api/relations'
        ) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/call/status' && method === 'GET') {
          return Promise.resolve(jsonResponse(callStatus));
        }
        if (url === '/api/call/token' && method === 'POST') {
          const payload: CallTokenResponse = {
            url: 'wss://livekit.example.test',
            token: 'fake-livekit-jwt',
            roomName: 'nri-panel',
            identity: 'player:char-1',
            displayName: 'Эльвира',
            isModerator: false,
            expiresAt: '2026-12-14T12:00:00.000Z',
          };
          return Promise.resolve(jsonResponse(payload));
        }
        if (url === '/api/call/presence' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as { inCall: boolean };
          callStatus = {
            ...callStatus,
            isActive: body.inCall,
            participantCount: body.inCall ? 1 : 0,
          };
          return Promise.resolve(jsonResponse(callStatus));
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });

    vi.stubGlobal('fetch', fetchMock);
    await mountRoute('/c/player-token-1');

    const callTabBtn = await screen.findByTestId('player-tab-call');
    expect(screen.queryByTestId('call-tab-live-badge')).toBeNull();

    // Another user joins -> SSE CALL_UPDATED -> Live badge appears on Call tab
    callStatus = { ...callStatus, isActive: true, participantCount: 1 };
    MockEventSource.instances[0]?.emitMessage({ type: 'CALL_UPDATED' });
    await screen.findByTestId('call-tab-live-badge');

    // Open full-screen Call tab -> requests permissions BEFORE showing real device names
    await fireEvent.click(callTabBtn);
    await screen.findByTestId('call-fullscreen-tab');

    await screen.findByText('MacBook Pro Microphone');
    expect(screen.getByText('FaceTime HD Camera')).toBeTruthy();
    expect(mediaStub.getUserMedia).toHaveBeenCalledTimes(1);
    expect(mediaStub.stopTrack).toHaveBeenCalledTimes(1);

    // Pre-join icon buttons: mic ON, camera OFF by default
    expect(
      screen.getByTestId('call-prejoin-mic-btn').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      screen.getByTestId('call-prejoin-cam-btn').getAttribute('aria-pressed'),
    ).toBe('false');

    // Join call -> spotlight displays speaking GM, right sidebar displays all participants + muted mic icon on Торин
    await fireEvent.click(screen.getByTestId('call-join-btn'));

    const stage = await screen.findByTestId('call-spotlight-stage');
    await waitFor(() => {
      expect(stage.getAttribute('data-spotlight-identity')).toBe('gm');
    });
    expect(stage.getAttribute('data-spotlight-reason')).toBe('speaker');

    expect(screen.getByTestId('call-participants-sidebar')).toBeTruthy();
    expect(screen.getByTestId('call-participant-muted-player:char-2')).toBeTruthy();
    expect(screen.queryByTestId('call-participant-muted-gm')).toBeNull();

    // Toggle mic via icon button
    await fireEvent.click(screen.getByTestId('call-toggle-mic-btn'));
    expect(controllers[0]?.micCalls).toEqual([false]);
    await screen.findByTestId('call-participant-muted-player:char-1');

    // Switch to another tab -> mini-bar appears, call stays connected (0 disconnect calls!)
    await fireEvent.click(screen.getByTestId('player-tab-party'));
    const miniBar = await screen.findByTestId('call-mini-bar');
    expect(miniBar.textContent).toContain('Говорит: Гейммастер');
    expect(controllers[0]?.disconnectCalls).toBe(0);

    // Return to Call tab from mini-bar
    await fireEvent.click(screen.getByTestId('call-mini-return-btn'));
    await screen.findByTestId('call-spotlight-stage');

    // ACCESS_REVOKED over SSE disconnects LiveKit immediately
    MockEventSource.instances[0]?.emitMessage({ type: 'ACCESS_REVOKED' });
    await waitFor(() => {
      expect(controllers[0]?.disconnectCalls).toBe(1);
    });
    await screen.findByText(/Ссылка недействительна/i);
  });

  it('allows GM to pin a participant onto the main spotlight stage and unpin back to active speaker', async () => {
    stubMediaDevicesWithPermissionFlow();

    let callStatus: CallStatus = {
      enabled: true,
      isActive: false,
      participantCount: 0,
      roomName: 'nri-panel',
      pinnedIdentity: null,
      activeRecorders: [],
    };

    setLiveKitSessionFactory((callbacks) => {
      return createFakeSessionController(callbacks).session;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/gm/characters' && method === 'GET') {
          return Promise.resolve(jsonResponse([makeGmCharacter()]));
        }
        if (url === '/api/call/status' && method === 'GET') {
          return Promise.resolve(jsonResponse(callStatus));
        }
        if (url === '/api/call/token' && method === 'POST') {
          const payload: CallTokenResponse = {
            url: 'wss://livekit.example.test',
            token: 'fake-gm-livekit-jwt',
            roomName: 'nri-panel',
            identity: 'gm',
            displayName: 'Гейммастер',
            isModerator: true,
            expiresAt: '2026-12-14T12:00:00.000Z',
          };
          return Promise.resolve(jsonResponse(payload));
        }
        if (url === '/api/call/presence' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as { inCall: boolean };
          callStatus = {
            ...callStatus,
            isActive: body.inCall,
            participantCount: body.inCall ? 1 : 0,
          };
          return Promise.resolve(jsonResponse(callStatus));
        }
        if (url === '/api/gm/call/pin' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as {
            identity: string | null;
          };
          callStatus = { ...callStatus, pinnedIdentity: body.identity };
          return Promise.resolve(jsonResponse(callStatus));
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });

    vi.stubGlobal('fetch', fetchMock);
    await mountRoute('/gm/gm-secret-token');

    const gmCallTab = await screen.findByTestId('gm-tab-call');
    await fireEvent.click(gmCallTab);
    await fireEvent.click(await screen.findByTestId('call-join-btn'));

    // Initially active speaker ('gm') is on spotlight
    const stage = await screen.findByTestId('call-spotlight-stage');
    await waitFor(() => {
      expect(stage.getAttribute('data-spotlight-identity')).toBe('gm');
    });

    // GM pins muted player Торин -> Spotlight switches to Торин with pinned badge + muted icon!
    await fireEvent.click(screen.getByTestId('call-pin-btn-player:char-2'));
    await waitFor(() => {
      expect(stage.getAttribute('data-spotlight-identity')).toBe(
        'player:char-2',
      );
      expect(stage.getAttribute('data-spotlight-reason')).toBe('pinned');
    });
    expect(screen.getByTestId('call-spotlight-pinned-badge')).toBeTruthy();
    expect(screen.getByTestId('call-spotlight-muted-icon')).toBeTruthy();

    // GM clicks Unpin -> Spotlight returns to speaking participant ('gm')
    await fireEvent.click(screen.getByTestId('call-spotlight-unpin-btn'));
    await waitFor(() => {
      expect(stage.getAttribute('data-spotlight-identity')).toBe('gm');
      expect(stage.getAttribute('data-spotlight-reason')).toBe('speaker');
    });
  });

  it('supports local audio-only and Canvas video+audio recording across tabs, syncs REC presence, and auto-stops on leave (TASK-21)', async () => {
    stubMediaDevicesWithPermissionFlow();

    let callStatus: CallStatus = {
      enabled: true,
      isActive: false,
      participantCount: 0,
      roomName: 'nri-panel',
      pinnedIdentity: null,
      activeRecorders: [],
    };

    const presencePayloads: Array<{
      inCall: boolean;
      isRecording?: boolean;
      clientId: string;
    }> = [];

    const startedModes: RecordingMode[] = [];
    const sceneUpdates: CallRecorderSceneSnapshot[] = [];
    let stopCalls = 0;

    setLiveKitSessionFactory((callbacks) => {
      return createFakeSessionController(callbacks).session;
    });

    setCallRecorderFactory((callbacks: CallRecorderCallbacks): CallRecorderInstance => {
      let currentMode: RecordingMode = 'video';
      let currentFileName = '';
      let active = false;

      return {
        async start(mode, initialScene) {
          currentMode = mode;
          startedModes.push(mode);
          sceneUpdates.push(initialScene);
          active = true;
          currentFileName =
            mode === 'video' ? 'nri-call-party-video.webm' : 'nri-call-party-audio.webm';
          callbacks.onProgress({
            durationSeconds: 12,
            bytesWritten: mode === 'video' ? 2_500_000 : 180_000,
            storageBackend: 'file-system',
            fileName: currentFileName,
          });
          return {
            started: true,
            fileName: currentFileName,
            storageBackend: 'file-system',
            mimeType: mode === 'video' ? 'video/webm;codecs=vp9,opus' : 'audio/webm;codecs=opus',
          };
        },
        updateScene(scene) {
          if (active) {
            sceneUpdates.push(scene);
          }
        },
        async stop(): Promise<CallRecordingResult | null> {
          if (!active) {
            return null;
          }
          active = false;
          stopCalls += 1;
          return {
            fileName: currentFileName,
            mode: currentMode,
            durationSeconds: 12,
            bytesWritten: currentMode === 'video' ? 2_500_000 : 180_000,
            storageBackend: 'file-system',
            mimeType:
              currentMode === 'video'
                ? 'video/webm;codecs=vp9,opus'
                : 'audio/webm;codecs=opus',
          };
        },
      };
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url === '/api/me' && method === 'GET') {
          return Promise.resolve(jsonResponse(makeCharacter()));
        }
        if (
          url === '/api/party' ||
          url === '/api/quests' ||
          url === '/api/relations'
        ) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url === '/api/call/status' && method === 'GET') {
          return Promise.resolve(jsonResponse(callStatus));
        }
        if (url === '/api/call/token' && method === 'POST') {
          const payload: CallTokenResponse = {
            url: 'wss://livekit.example.test',
            token: 'fake-livekit-jwt',
            roomName: 'nri-panel',
            identity: 'player:char-1',
            displayName: 'Эльвира',
            isModerator: false,
            expiresAt: '2026-12-16T12:00:00.000Z',
          };
          return Promise.resolve(jsonResponse(payload));
        }
        if (url === '/api/call/presence' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            inCall: boolean;
            isRecording?: boolean;
            clientId: string;
          };
          presencePayloads.push(body);
          callStatus = {
            ...callStatus,
            isActive: body.inCall,
            participantCount: body.inCall ? 1 : 0,
            activeRecorders:
              body.inCall && body.isRecording
                ? [{ identity: 'player:char-1', displayName: 'Эльвира' }]
                : [],
          };
          return Promise.resolve(jsonResponse(callStatus));
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      });

    vi.stubGlobal('fetch', fetchMock);
    await mountRoute('/c/player-token-1');

    await fireEvent.click(await screen.findByTestId('player-tab-call'));
    await fireEvent.click(await screen.findByTestId('call-join-btn'));
    await screen.findByTestId('call-spotlight-stage');

    // Open recording options popover -> choose Audio-only mode and start
    await fireEvent.click(screen.getByTestId('call-record-btn'));
    await screen.findByTestId('call-record-popover');
    await fireEvent.click(screen.getByTestId('call-record-mode-audio'));
    await fireEvent.click(screen.getByTestId('call-record-start-btn'));

    const localRecBadge = await screen.findByTestId('call-local-recording-badge');
    expect(localRecBadge.textContent).toContain('Аудио');
    expect(localRecBadge.textContent).toContain('00:12');
    expect(startedModes).toEqual(['audio']);
    expect(
      presencePayloads.some((p) => p.inCall && p.isRecording === true),
    ).toBe(true);

    // Switch to another tab inside NRI Panel -> recording continues and mini-bar shows REC + Stop button
    await fireEvent.click(screen.getByTestId('player-tab-party'));
    const miniRecBadge = await screen.findByTestId('call-mini-rec-badge');
    expect(miniRecBadge.textContent).toContain('REC 00:12');
    expect(stopCalls).toBe(0);

    // Stop recording right from the mini-bar
    await fireEvent.click(screen.getByTestId('call-mini-stop-rec-btn'));
    await waitFor(() => {
      expect(stopCalls).toBe(1);
    });
    expect(
      presencePayloads.some((p) => p.inCall && p.isRecording === false),
    ).toBe(true);

    // Return to Call tab -> confirmation banner displays saved audio filename
    await fireEvent.click(screen.getByTestId('call-mini-return-btn'));
    const savedBanner = await screen.findByTestId('call-recording-saved-banner');
    expect(savedBanner.textContent).toContain('nri-call-party-audio.webm');
    expect(savedBanner.textContent).toContain('Только аудио');

    // Start Canvas Video + Audio recording
    await fireEvent.click(screen.getByTestId('call-record-btn'));
    await screen.findByTestId('call-record-popover');
    await fireEvent.click(screen.getByTestId('call-record-mode-video'));
    await fireEvent.click(screen.getByTestId('call-record-start-btn'));

    const videoRecBadge = await screen.findByTestId('call-local-recording-badge');
    expect(videoRecBadge.textContent).toContain('Видео');
    expect(startedModes).toEqual(['audio', 'video']);

    // Remote participant starts recording -> SSE CALL_UPDATED shows remote REC badge
    callStatus = {
      ...callStatus,
      activeRecorders: [
        { identity: 'gm', displayName: 'Гейммастер' },
        { identity: 'player:char-1', displayName: 'Эльвира' },
      ],
    };
    MockEventSource.instances[0]?.emitMessage({ type: 'CALL_UPDATED' });
    const remoteRecBadge = await screen.findByTestId(
      'call-remote-recording-badge',
    );
    expect(remoteRecBadge.textContent).toContain('Гейммастер');

    // Leaving call while recording automatically stops and saves the recording
    await fireEvent.click(screen.getByTestId('call-leave-btn'));
    await waitFor(() => {
      expect(stopCalls).toBe(2);
    });
    const savedVideoBanner = await screen.findByTestId(
      'call-recording-saved-banner',
    );
    expect(savedVideoBanner.textContent).toContain('nri-call-party-video.webm');
    expect(savedVideoBanner.textContent).toContain('Видео + аудио');
  });
});
