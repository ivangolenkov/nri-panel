import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildRecordingFilename,
  type CallRecorderSceneSnapshot,
  createCallRecorder,
  extensionForMimeType,
  formatRecordingBytes,
  formatRecordingDuration,
  pickSupportedMimeType,
  setCallRecorderFactory,
} from '../services/call-recorder';

class FakeAudioContext {
  state: AudioContextState = 'running';
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);

  createMediaStreamDestination() {
    return {
      stream: {
        getAudioTracks: () => [{ id: 'mixed-audio-1', kind: 'audio', stop: vi.fn() }],
      },
    };
  }

  createOscillator() {
    return {
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      disconnect: vi.fn(),
    };
  }

  createGain() {
    return {
      gain: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }

  createMediaStreamSource() {
    return {
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  }
}

class FakeMediaStream {
  private readonly tracks: Array<{ id?: string; kind?: string; stop?: () => void }>;

  constructor(tracks: Array<{ id?: string; kind?: string; stop?: () => void }> = []) {
    this.tracks = tracks;
  }

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }

  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
}

class FakeMediaRecorder {
  static isTypeSupported = vi.fn((mime: string) =>
    mime === 'audio/webm;codecs=opus' || mime === 'video/webm;codecs=vp9,opus',
  );

  static instances: FakeMediaRecorder[] = [];

  state: RecordingState = 'inactive';
  mimeType: string;
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(
    public readonly stream: MediaStream,
    public readonly options?: MediaRecorderOptions,
  ) {
    this.mimeType = options?.mimeType ?? 'video/webm';
    FakeMediaRecorder.instances.push(this);
  }

  start(): void {
    this.state = 'recording';
  }

  emitChunk(sizeBytes: number): void {
    const chunk = new Blob([new Uint8Array(sizeBytes)], { type: this.mimeType });
    this.ondataavailable?.({ data: chunk } as BlobEvent);
  }

  stop(): void {
    this.state = 'inactive';
    this.emitChunk(256);
    this.onstop?.(new Event('stop'));
  }
}

function makeScene(): CallRecorderSceneSnapshot {
  return {
    participants: [
      {
        identity: 'gm',
        name: 'Гейммастер',
        role: 'GM',
        characterId: null,
        avatarUrl: null,
        isLocal: true,
        isSpeaking: true,
        micEnabled: true,
        cameraEnabled: false,
        screenShareEnabled: false,
        cameraTrack: null,
        screenShareTrack: null,
        audioTrack: null,
        localAudioTrack: null,
        screenShareAudioTrack: null,
      },
    ],
    spotlightParticipant: {
      identity: 'gm',
      name: 'Гейммастер',
      role: 'GM',
      characterId: null,
      avatarUrl: null,
      isLocal: true,
      isSpeaking: true,
      micEnabled: true,
      cameraEnabled: false,
      screenShareEnabled: false,
      cameraTrack: null,
      screenShareTrack: null,
      audioTrack: null,
      localAudioTrack: null,
      screenShareAudioTrack: null,
    },
    spotlightReason: 'speaker',
    participantVolumes: {},
    roomName: 'Dragon Campaign',
  };
}

describe('Call Recorder Service (TASK-21)', () => {
  afterEach(() => {
    FakeMediaRecorder.instances = [];
    setCallRecorderFactory(null);
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('picks best supported MIME types, extensions, filenames, and human-readable formatters', () => {
    expect(
      pickSupportedMimeType('audio', (m) => m === 'audio/mp4'),
    ).toBe('audio/mp4');
    expect(
      pickSupportedMimeType('video', (m) => m === 'video/webm;codecs=vp8,opus'),
    ).toBe('video/webm;codecs=vp8,opus');
    expect(pickSupportedMimeType('audio', () => false)).toBe('');

    expect(extensionForMimeType('audio/mp4', 'audio')).toBe('m4a');
    expect(extensionForMimeType('video/mp4', 'video')).toBe('mp4');
    expect(extensionForMimeType('audio/ogg;codecs=opus', 'audio')).toBe('ogg');
    expect(extensionForMimeType('video/webm;codecs=vp9,opus', 'video')).toBe('webm');

    const date = new Date(2026, 11, 16, 1, 5, 9);
    expect(buildRecordingFilename('video', 'webm', 'Campaign #1!', date)).toBe(
      'nri-call-campaign-1-2026-12-16_01-05-09-video.webm',
    );
    expect(buildRecordingFilename('audio', 'webm', null, date)).toBe(
      'nri-call-party-2026-12-16_01-05-09-audio.webm',
    );

    expect(formatRecordingDuration(0)).toBe('00:00');
    expect(formatRecordingDuration(125)).toBe('02:05');
    expect(formatRecordingDuration(3723)).toBe('01:02:03');

    expect(formatRecordingBytes(512)).toBe('512 Б');
    expect(formatRecordingBytes(1536)).toBe('1.5 КБ');
    expect(formatRecordingBytes(5 * 1024 * 1024)).toBe('5.0 МБ');
  });

  it('returns cancelled without error when user cancels showSaveFilePicker', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    const abortErr = new Error('User cancelled');
    abortErr.name = 'AbortError';
    (window as unknown as Record<string, unknown>).showSaveFilePicker = vi
      .fn()
      .mockRejectedValue(abortErr);

    const onError = vi.fn();
    const recorder = createCallRecorder({
      onProgress: vi.fn(),
      onError,
    });

    const result = await recorder.start('audio', makeScene());
    expect(result).toEqual({ started: false, cancelled: true });
    expect(onError).not.toHaveBeenCalled();
  });

  it('streams audio-only chunks directly to disk via File System Access API and closes on stop', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    const writeSpy = vi.fn().mockResolvedValue(undefined);
    const closeSpy = vi.fn().mockResolvedValue(undefined);

    (window as unknown as Record<string, unknown>).showSaveFilePicker = vi
      .fn()
      .mockResolvedValue({
        name: 'session-audio.webm',
        createWritable: vi.fn().mockResolvedValue({
          write: writeSpy,
          close: closeSpy,
        }),
      });

    const onProgress = vi.fn();
    const recorder = createCallRecorder({
      onProgress,
      onError: vi.fn(),
    });

    const startRes = await recorder.start('audio', makeScene());
    expect(startRes.started).toBe(true);
    expect(startRes.storageBackend).toBe('file-system');
    expect(startRes.fileName).toBe('session-audio.webm');

    FakeMediaRecorder.instances[0]?.emitChunk(1024);

    const stopRes = await recorder.stop();
    expect(stopRes).toMatchObject({
      fileName: 'session-audio.webm',
      mode: 'audio',
      storageBackend: 'file-system',
      bytesWritten: 1280,
    });
    expect(writeSpy).toHaveBeenCalledTimes(2);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalled();
  });

  it('mounts hidden Canvas video host for video+audio mode, falls back to Blob download, and cleans up on stop', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('MediaStream', FakeMediaStream);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('Worker', undefined);

    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    };

    const stopCanvasTrack = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      fakeCtx as unknown as CanvasRenderingContext2D,
    );
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
      configurable: true,
      value: vi.fn(() => ({
        getTracks: () => [{ kind: 'video', stop: stopCanvasTrack }],
        getVideoTracks: () => [{ kind: 'video', stop: stopCanvasTrack }],
      })),
    });

    const createObjectUrlSpy = vi.fn(() => 'blob:test-recording');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const recorder = createCallRecorder({
      onProgress: vi.fn(),
      onError: vi.fn(),
    });

    const startRes = await recorder.start('video', makeScene());
    expect(startRes.started).toBe(true);
    expect(startRes.storageBackend).toBe('memory-blob');
    expect(
      document.querySelector('[data-testid="call-recorder-video-host"]'),
    ).not.toBeNull();
    expect(fakeCtx.fillRect).toHaveBeenCalled();

    FakeMediaRecorder.instances[0]?.emitChunk(2048);

    const stopRes = await recorder.stop();
    expect(stopRes).toMatchObject({
      mode: 'video',
      storageBackend: 'memory-blob',
      bytesWritten: 2304,
    });
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(stopCanvasTrack).toHaveBeenCalledTimes(1);
    expect(
      document.querySelector('[data-testid="call-recorder-video-host"]'),
    ).toBeNull();
  });
});
