import type { Track } from 'livekit-client';
import type { CallParticipantSnapshot } from './livekit';

export type RecordingMode = 'audio' | 'video';
export type RecordingStatus = 'idle' | 'starting' | 'recording' | 'stopping';
export type RecordingStorageBackend = 'file-system' | 'memory-blob';
export type RecorderSpotlightReason = 'pinned' | 'screen' | 'speaker' | 'default';

export interface CallRecorderSceneSnapshot {
  participants: CallParticipantSnapshot[];
  spotlightParticipant: CallParticipantSnapshot | null;
  spotlightReason: RecorderSpotlightReason;
  participantVolumes: Record<string, number>;
  roomName: string | null;
}

export interface CallRecordingProgress {
  durationSeconds: number;
  bytesWritten: number;
  storageBackend: RecordingStorageBackend;
  fileName: string;
}

export interface CallRecordingResult {
  fileName: string;
  mode: RecordingMode;
  durationSeconds: number;
  bytesWritten: number;
  storageBackend: RecordingStorageBackend;
  mimeType: string;
}

export interface CallRecorderStartResult {
  started: boolean;
  cancelled?: boolean;
  fileName?: string;
  storageBackend?: RecordingStorageBackend;
  mimeType?: string;
}

export interface CallRecorderCallbacks {
  onProgress: (progress: CallRecordingProgress) => void;
  onError: (message: string) => void;
}

export interface CallRecorderInstance {
  start(
    mode: RecordingMode,
    initialScene: CallRecorderSceneSnapshot,
  ): Promise<CallRecorderStartResult>;
  updateScene(scene: CallRecorderSceneSnapshot): void;
  stop(): Promise<CallRecordingResult | null>;
}

export type CallRecorderFactory = (
  callbacks: CallRecorderCallbacks,
) => CallRecorderInstance;

interface FileSystemWritableFileStreamLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemFileHandleLike {
  name?: string;
  createWritable(): Promise<FileSystemWritableFileStreamLike>;
}

interface SaveFilePickerOptionsLike {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

interface WindowWithRecordingApis extends Window {
  showSaveFilePicker?: (
    options?: SaveFilePickerOptionsLike,
  ) => Promise<FileSystemFileHandleLike>;
  webkitAudioContext?: typeof AudioContext;
}

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const CANVAS_FPS = 24;
const TIMESLICE_MS = 3_000;
const VIDEO_BITS_PER_SECOND = 1_800_000;
const AUDIO_BITS_PER_SECOND = 128_000;

const AUDIO_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

const VIDEO_MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
];

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithRecordingApis;
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isCallRecordingSupported(): boolean {
  if (recorderFactory !== createDefaultCallRecorder) {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    getAudioContextConstructor() !== null
  );
}

export function supportsDirectDiskRecording(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const win = window as WindowWithRecordingApis;
  return typeof win.showSaveFilePicker === 'function';
}

export function pickSupportedMimeType(
  mode: RecordingMode,
  isTypeSupported?: (mimeType: string) => boolean,
): string {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return '';
  }

  const candidates =
    mode === 'video' ? VIDEO_MIME_CANDIDATES : AUDIO_MIME_CANDIDATES;

  for (const mime of candidates) {
    try {
      if (checker(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser-specific errors for unknown codec strings
    }
  }
  return '';
}

export function extensionForMimeType(
  mimeType: string,
  mode: RecordingMode,
): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('mp4')) {
    return mode === 'audio' ? 'm4a' : 'mp4';
  }
  if (normalized.includes('ogg')) {
    return 'ogg';
  }
  return 'webm';
}

export function buildRecordingFilename(
  mode: RecordingMode,
  extension: string,
  roomName: string | null = null,
  date: Date = new Date(),
): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-') +
    '_' +
    [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds())].join(
      '-',
    );
  const safeRoom = (roomName ?? 'party')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const prefix = safeRoom.length > 0 ? safeRoom : 'party';
  const modeTag = mode === 'video' ? 'video' : 'audio';
  return `nri-call-${prefix}-${stamp}-${modeTag}.${extension}`;
}

export function formatRecordingDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatRecordingBytes(bytes: number): string {
  const safe = Math.max(0, bytes);
  if (safe < 1024) {
    return `${safe} Б`;
  }
  if (safe < 1024 * 1024) {
    return `${(safe / 1024).toFixed(1)} КБ`;
  }
  if (safe < 1024 * 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(1)} МБ`;
  }
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  return (err as { name?: unknown }).name === 'AbortError';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function extractMediaStreamTrack(track: Track | null | undefined): MediaStreamTrack | null {
  if (!track) {
    return null;
  }
  const candidate = track.mediaStreamTrack;
  if (!candidate || candidate.readyState === 'ended') {
    return null;
  }
  return candidate;
}

class CallAudioMixer {
  private readonly audioCtx: AudioContext;
  private readonly destination: MediaStreamAudioDestinationNode;
  private readonly keepAliveOsc: OscillatorNode | null;
  private readonly keepAliveGain: GainNode | null;
  private readonly sources = new Map<
    string,
    {
      trackId: string;
      source: MediaStreamAudioSourceNode;
      gain: GainNode;
    }
  >();

  constructor() {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      throw new Error('Браузер не поддерживает Web Audio API для записи звука.');
    }
    this.audioCtx = new AudioCtx();
    this.destination = this.audioCtx.createMediaStreamDestination();

    // Feed an inaudible zero-gain tone into the recording destination so
    // MediaRecorder receives continuous clock-locked audio frames even when
    // every participant is muted.
    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(this.destination);
      osc.start();
      this.keepAliveOsc = osc;
      this.keepAliveGain = gain;
    } catch {
      this.keepAliveOsc = null;
      this.keepAliveGain = null;
    }
  }

  async ensureRunning(): Promise<void> {
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {});
    }
  }

  getStream(): MediaStream {
    return this.destination.stream;
  }

  syncParticipants(
    participants: CallParticipantSnapshot[],
    participantVolumes: Record<string, number>,
  ): void {
    const desired = new Map<
      string,
      { mediaStreamTrack: MediaStreamTrack; volume: number }
    >();

    for (const participant of participants) {
      if (participant.isLocal) {
        const localTrack = extractMediaStreamTrack(participant.localAudioTrack);
        if (localTrack) {
          desired.set(`local-mic:${participant.identity}`, {
            mediaStreamTrack: localTrack,
            volume: 1,
          });
        }
      } else {
        const remoteTrack = extractMediaStreamTrack(participant.audioTrack);
        if (remoteTrack) {
          const rawVol = participantVolumes[participant.identity];
          const volume =
            typeof rawVol === 'number'
              ? Math.min(1, Math.max(0, rawVol))
              : 1;
          desired.set(`remote-mic:${participant.identity}`, {
            mediaStreamTrack: remoteTrack,
            volume,
          });
        }
      }

      const screenAudio = extractMediaStreamTrack(
        participant.screenShareAudioTrack,
      );
      if (screenAudio) {
        desired.set(`screen-audio:${participant.identity}`, {
          mediaStreamTrack: screenAudio,
          volume: 1,
        });
      }
    }

    for (const [key, entry] of Array.from(this.sources.entries())) {
      const next = desired.get(key);
      if (!next || next.mediaStreamTrack.id !== entry.trackId) {
        try {
          entry.source.disconnect();
          entry.gain.disconnect();
        } catch {
          // ignore disconnect errors during teardown
        }
        this.sources.delete(key);
      }
    }

    for (const [key, spec] of desired.entries()) {
      const existing = this.sources.get(key);
      if (existing) {
        existing.gain.gain.value = spec.volume;
        continue;
      }

      try {
        const stream = new MediaStream([spec.mediaStreamTrack]);
        const source = this.audioCtx.createMediaStreamSource(stream);
        const gain = this.audioCtx.createGain();
        gain.gain.value = spec.volume;
        source.connect(gain);
        gain.connect(this.destination);
        this.sources.set(key, {
          trackId: spec.mediaStreamTrack.id,
          source,
          gain,
        });
      } catch {
        // Ignore transient track attachment failures; next sync will retry
      }
    }
  }

  async dispose(): Promise<void> {
    for (const entry of this.sources.values()) {
      try {
        entry.source.disconnect();
        entry.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.sources.clear();

    try {
      this.keepAliveOsc?.stop();
      this.keepAliveOsc?.disconnect();
      this.keepAliveGain?.disconnect();
    } catch {
      // ignore
    }

    await this.audioCtx.close().catch(() => {});
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawVideoFitted(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number,
  fit: 'cover' | 'contain',
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) {
    return false;
  }

  const videoRatio = vw / vh;
  const boxRatio = w / h;

  if (fit === 'contain') {
    let drawW = w;
    let drawH = h;
    if (videoRatio > boxRatio) {
      drawH = w / videoRatio;
    } else {
      drawW = h * videoRatio;
    }
    const dx = x + (w - drawW) / 2;
    const dy = y + (h - drawH) / 2;
    ctx.drawImage(video, dx, dy, drawW, drawH);
    return true;
  }

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoRatio > boxRatio) {
    sw = vh * boxRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / boxRatio;
    sy = (vh - sh) / 2;
  }
  ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
  return true;
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  const ellipsis = '…';
  let result = text;
  while (
    result.length > 1 &&
    ctx.measureText(result + ellipsis).width > maxWidth
  ) {
    result = result.slice(0, -1);
  }
  return result + ellipsis;
}

class CallCanvasCompositor {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly videoHost: HTMLDivElement;
  private readonly attachedVideos = new Map<
    string,
    { track: Track; videoEl: HTMLVideoElement }
  >();
  private readonly avatarCache = new Map<string, HTMLImageElement | null>();
  private scene: CallRecorderSceneSnapshot;
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private capturedStream: MediaStream | null = null;

  constructor(initialScene: CallRecorderSceneSnapshot) {
    this.scene = initialScene;
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_WIDTH;
    this.canvas.height = CANVAS_HEIGHT;

    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('Не удалось инициализировать 2D Canvas для записи видео.');
    }
    this.ctx = context;

    // Keep hidden video elements inside viewport bounds with non-zero dimensions
    // so LiveKit adaptiveStream continues feeding crisp frames even when the
    // user navigates to Character / Quests / Party tabs inside NRI Panel.
    this.videoHost = document.createElement('div');
    this.videoHost.setAttribute('aria-hidden', 'true');
    this.videoHost.dataset.testid = 'call-recorder-video-host';
    this.videoHost.style.position = 'fixed';
    this.videoHost.style.top = '0';
    this.videoHost.style.left = '0';
    this.videoHost.style.width = '640px';
    this.videoHost.style.height = '360px';
    this.videoHost.style.opacity = '0.001';
    this.videoHost.style.pointerEvents = 'none';
    this.videoHost.style.overflow = 'hidden';
    this.videoHost.style.zIndex = '-1';
    document.body.appendChild(this.videoHost);

    this.syncVideoElements(initialScene.participants);
    this.renderFrame();
  }

  start(): MediaStream {
    this.startFrameLoop();
    this.capturedStream = this.canvas.captureStream(CANVAS_FPS);
    return this.capturedStream;
  }

  updateScene(scene: CallRecorderSceneSnapshot): void {
    this.scene = scene;
    this.syncVideoElements(scene.participants);
  }

  private startFrameLoop(): void {
    const intervalMs = Math.round(1000 / CANVAS_FPS);
    if (
      typeof Worker !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const script = `
          const id = setInterval(() => { postMessage(0); }, ${intervalMs});
          onmessage = () => { clearInterval(id); close(); };
        `;
        const blob = new Blob([script], { type: 'application/javascript' });
        this.workerUrl = URL.createObjectURL(blob);
        this.worker = new Worker(this.workerUrl);
        this.worker.onmessage = () => {
          this.renderFrame();
        };
        return;
      } catch {
        this.cleanupWorker();
      }
    }

    this.fallbackTimer = setInterval(() => {
      this.renderFrame();
    }, intervalMs);
  }

  private cleanupWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage('stop');
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    if (this.fallbackTimer) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private syncVideoElements(participants: CallParticipantSnapshot[]): void {
    const desired = new Map<string, Track>();
    for (const participant of participants) {
      if (participant.cameraEnabled && participant.cameraTrack) {
        desired.set(`cam:${participant.identity}`, participant.cameraTrack);
      }
      if (participant.screenShareEnabled && participant.screenShareTrack) {
        desired.set(
          `screen:${participant.identity}`,
          participant.screenShareTrack,
        );
      }
      if (participant.avatarUrl) {
        this.preloadAvatar(participant.avatarUrl);
      }
    }

    for (const [key, entry] of Array.from(this.attachedVideos.entries())) {
      const next = desired.get(key);
      if (!next || next !== entry.track) {
        try {
          entry.track.detach(entry.videoEl);
        } catch {
          // ignore
        }
        entry.videoEl.remove();
        this.attachedVideos.delete(key);
      }
    }

    for (const [key, track] of desired.entries()) {
      if (this.attachedVideos.has(key)) {
        continue;
      }
      const videoEl = document.createElement('video');
      videoEl.autoplay = true;
      videoEl.playsInline = true;
      videoEl.muted = true;
      videoEl.style.width = '640px';
      videoEl.style.height = '360px';
      videoEl.style.position = 'absolute';
      videoEl.style.top = '0';
      videoEl.style.left = '0';

      try {
        track.attach(videoEl);
      } catch {
        // ignore
      }
      this.videoHost.appendChild(videoEl);
      void videoEl.play?.().catch(() => {});
      this.attachedVideos.set(key, { track, videoEl });
    }
  }

  private preloadAvatar(url: string): void {
    if (this.avatarCache.has(url)) {
      return;
    }
    this.avatarCache.set(url, null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.avatarCache.set(url, img);
    };
    img.onerror = () => {
      this.avatarCache.set(url, null);
    };
    img.src = url;
  }

  private drawAvatarCircle(
    cx: number,
    cy: number,
    radius: number,
    participant: CallParticipantSnapshot,
  ): void {
    const ctx = this.ctx;
    ctx.save();

    if (participant.isSpeaking) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle =
      participant.role === 'GM' ? 'rgba(245, 158, 11, 0.2)' : '#1e293b';
    ctx.fill();

    const avatarImg = participant.avatarUrl
      ? this.avatarCache.get(participant.avatarUrl) ?? null
      : null;

    if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
      ctx.clip();
      const ratio = avatarImg.naturalWidth / avatarImg.naturalHeight;
      const size = (radius - 2) * 2;
      let sw = avatarImg.naturalWidth;
      let sh = avatarImg.naturalHeight;
      let sx = 0;
      let sy = 0;
      if (ratio > 1) {
        sw = sh;
        sx = (avatarImg.naturalWidth - sw) / 2;
      } else {
        sh = sw;
        sy = (avatarImg.naturalHeight - sh) / 2;
      }
      ctx.drawImage(
        avatarImg,
        sx,
        sy,
        sw,
        sh,
        cx - size / 2,
        cy - size / 2,
        size,
        size,
      );
      ctx.restore();
    } else {
      ctx.fillStyle = participant.role === 'GM' ? '#fde68a' : '#e2e8f0';
      ctx.font = `700 ${Math.round(radius * 0.72)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getInitials(participant.name), cx, cy + 2);
    }

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = radius >= 40 ? 4 : 2.5;
    ctx.strokeStyle = participant.isSpeaking
      ? '#34d399'
      : participant.role === 'GM'
        ? 'rgba(251, 191, 36, 0.75)'
        : '#334155';
    ctx.stroke();

    ctx.restore();
  }

  private drawMutedBadge(cx: number, cy: number, radius: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#e11d48';
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const d = radius * 0.45;
    ctx.beginPath();
    ctx.moveTo(cx - d, cy - d);
    ctx.lineTo(cx + d, cy + d);
    ctx.moveTo(cx + d, cy - d);
    ctx.lineTo(cx - d, cy + d);
    ctx.stroke();
    ctx.restore();
  }

  private drawPill(
    x: number,
    y: number,
    text: string,
    options: {
      bg: string;
      border: string;
      color: string;
      dotColor?: string;
    },
  ): number {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    const textWidth = ctx.measureText(text).width;
    const dotPad = options.dotColor ? 14 : 0;
    const width = textWidth + 24 + dotPad;
    const height = 28;

    drawRoundedRectPath(ctx, x, y, width, height, 14);
    ctx.fillStyle = options.bg;
    ctx.fill();
    ctx.strokeStyle = options.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    let textX = x + 12;
    if (options.dotColor) {
      ctx.beginPath();
      ctx.arc(x + 15, y + height / 2, 4, 0, Math.PI * 2);
      ctx.fillStyle = options.dotColor;
      ctx.fill();
      textX = x + 25;
    }

    ctx.fillStyle = options.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, textX, y + height / 2 + 0.5);
    ctx.restore();

    return width;
  }

  private renderSpotlight(
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const ctx = this.ctx;
    const participant = this.scene.spotlightParticipant;
    const reason = this.scene.spotlightReason;

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 20);
    ctx.clip();

    const bgGrad = ctx.createLinearGradient(x, y, x, y + h);
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, w, h);

    if (participant) {
      const isScreen =
        reason === 'screen' &&
        participant.screenShareEnabled &&
        Boolean(participant.screenShareTrack);

      const videoKey = isScreen
        ? `screen:${participant.identity}`
        : `cam:${participant.identity}`;
      const videoEntry = this.attachedVideos.get(videoKey);

      let drewVideo = false;
      if (videoEntry) {
        if (isScreen) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(x, y, w, h);
        }
        drewVideo = drawVideoFitted(
          ctx,
          videoEntry.videoEl,
          x,
          y,
          w,
          h,
          isScreen ? 'contain' : 'cover',
        );
      }

      if (!drewVideo) {
        this.drawAvatarCircle(x + w / 2, y + h / 2 - 18, 78, participant);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 16px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Камера выключена', x + w / 2, y + h / 2 + 92);
      }

      // Top-left status pills
      let pillX = x + 18;
      const pillY = y + 18;
      if (reason === 'pinned') {
        pillX +=
          this.drawPill(pillX, pillY, 'Закреплён мастером', {
            bg: 'rgba(2, 6, 23, 0.85)',
            border: 'rgba(251, 191, 36, 0.65)',
            color: '#fde68a',
          }) + 10;
      } else if (isScreen) {
        pillX +=
          this.drawPill(pillX, pillY, 'Демонстрация экрана', {
            bg: 'rgba(2, 6, 23, 0.85)',
            border: 'rgba(56, 189, 248, 0.65)',
            color: '#bae6fd',
          }) + 10;
      }

      if (participant.isSpeaking) {
        this.drawPill(pillX, pillY, 'Говорит', {
          bg: 'rgba(2, 6, 23, 0.85)',
          border: 'rgba(52, 211, 153, 0.6)',
          color: '#a7f3d0',
          dotColor: '#34d399',
        });
      }

      // Bottom-left name plate
      const label = participant.role === 'GM'
        ? `ГМ · ${participant.name}`
        : participant.name;
      ctx.font = '600 16px system-ui, -apple-system, sans-serif';
      const displayName = truncateText(ctx, label, w - 120);
      const textWidth = ctx.measureText(displayName).width;
      const mutedExtra = participant.micEnabled ? 0 : 28;
      const plateW = textWidth + 30 + mutedExtra;
      const plateH = 38;
      const plateX = x + 18;
      const plateY = y + h - plateH - 18;

      drawRoundedRectPath(ctx, plateX, plateY, plateW, plateH, 12);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayName, plateX + 14, plateY + plateH / 2 + 0.5);

      if (!participant.micEnabled) {
        this.drawMutedBadge(
          plateX + plateW - 18,
          plateY + plateH / 2,
          10,
        );
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Ожидание участников звонка...', x + w / 2, y + h / 2);
    }

    ctx.restore();

    // Outer border
    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 20);
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      reason === 'pinned'
        ? 'rgba(251, 191, 36, 0.75)'
        : participant?.isSpeaking
          ? 'rgba(52, 211, 153, 0.75)'
          : '#1e293b';
    ctx.stroke();
    ctx.restore();
  }

  private renderSidebar(
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const ctx = this.ctx;
    const participants = this.scene.participants;

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 20);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('УЧАСТНИКИ', x + 16, y + 24);

    const countText = String(participants.length);
    const countW = Math.max(26, ctx.measureText(countText).width + 14);
    drawRoundedRectPath(ctx, x + w - 16 - countW, y + 13, countW, 22, 11);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.fillText(countText, x + w - 16 - countW / 2, y + 24.5);

    const listX = x + 12;
    const listY = y + 46;
    const listW = w - 24;
    const listH = h - 58;

    const maxVisible = Math.min(participants.length, 6);
    const gap = 10;
    const tileH =
      maxVisible > 0
        ? Math.min(138, Math.floor((listH - gap * (maxVisible - 1)) / maxVisible))
        : 0;

    for (let i = 0; i < maxVisible; i += 1) {
      const p = participants[i];
      if (!p) {
        continue;
      }
      const tileY = listY + i * (tileH + gap);
      const isSpotlight = this.scene.spotlightParticipant?.identity === p.identity;

      ctx.save();
      drawRoundedRectPath(ctx, listX, tileY, listW, tileH, 14);
      ctx.clip();

      ctx.fillStyle = '#020617';
      ctx.fillRect(listX, tileY, listW, tileH);

      const videoEntry = this.attachedVideos.get(`cam:${p.identity}`);
      const drewVideo = videoEntry
        ? drawVideoFitted(ctx, videoEntry.videoEl, listX, tileY, listW, tileH, 'cover')
        : false;

      if (!drewVideo) {
        const avatarRadius = Math.max(18, Math.min(30, Math.floor(tileH * 0.25)));
        this.drawAvatarCircle(
          listX + listW / 2,
          tileY + (tileH - 26) / 2,
          avatarRadius,
          p,
        );
      }

      // Bottom bar
      const barH = 26;
      const barY = tileY + tileH - barH;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(listX, barY, listW, barH);

      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      const title = p.role === 'GM' ? `ГМ · ${p.name}` : p.name;
      const maxNameW = listW - (p.micEnabled ? 20 : 40);
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, title, maxNameW), listX + 10, barY + barH / 2 + 0.5);

      if (!p.micEnabled) {
        this.drawMutedBadge(listX + listW - 14, barY + barH / 2, 7.5);
      }

      ctx.restore();

      // Tile border
      ctx.save();
      drawRoundedRectPath(ctx, listX, tileY, listW, tileH, 14);
      ctx.lineWidth = isSpotlight || p.isSpeaking ? 2 : 1;
      ctx.strokeStyle = p.isSpeaking
        ? '#34d399'
        : isSpotlight
          ? 'rgba(251, 191, 36, 0.7)'
          : '#334155';
      ctx.stroke();
      ctx.restore();
    }

    if (participants.length > maxVisible) {
      const hiddenCount = participants.length - maxVisible;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `и ещё +${hiddenCount}`,
        x + w / 2,
        y + h - 8,
      );
    }

    ctx.restore();
  }

  private renderFrame(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const pad = 16;
    const gap = 14;
    const sidebarW = 280;
    const stageW = CANVAS_WIDTH - pad * 2 - gap - sidebarW;
    const contentH = CANVAS_HEIGHT - pad * 2;

    this.renderSpotlight(pad, pad, stageW, contentH);
    this.renderSidebar(pad + stageW + gap, pad, sidebarW, contentH);
  }

  dispose(): void {
    this.cleanupWorker();

    if (this.capturedStream) {
      for (const track of this.capturedStream.getTracks()) {
        track.stop();
      }
      this.capturedStream = null;
    }

    for (const entry of this.attachedVideos.values()) {
      try {
        entry.track.detach(entry.videoEl);
      } catch {
        // ignore
      }
      entry.videoEl.remove();
    }
    this.attachedVideos.clear();
    this.avatarCache.clear();
    this.videoHost.remove();
  }
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

function createDefaultCallRecorder(
  callbacks: CallRecorderCallbacks,
): CallRecorderInstance {
  let activeMode: RecordingMode = 'audio';
  let activeMimeType = '';
  let activeFileName = '';
  let activeStorageBackend: RecordingStorageBackend = 'memory-blob';
  let startedAtMs = 0;
  let bytesWritten = 0;

  let mediaRecorder: MediaRecorder | null = null;
  let audioMixer: CallAudioMixer | null = null;
  let canvasCompositor: CallCanvasCompositor | null = null;
  let writableStream: FileSystemWritableFileStreamLike | null = null;
  let writeChain: Promise<void> = Promise.resolve();
  let writeFailed = false;
  let chunks: Blob[] = [];
  let progressTimer: ReturnType<typeof setInterval> | null = null;
  let stoppingPromise: Promise<CallRecordingResult | null> | null = null;

  const emitProgress = (): void => {
    if (!startedAtMs || !activeFileName) {
      return;
    }
    const elapsed = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
    callbacks.onProgress({
      durationSeconds: elapsed,
      bytesWritten,
      storageBackend: activeStorageBackend,
      fileName: activeFileName,
    });
  };

  const cleanupInternals = async (): Promise<void> => {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
    if (canvasCompositor) {
      canvasCompositor.dispose();
      canvasCompositor = null;
    }
    if (audioMixer) {
      await audioMixer.dispose();
      audioMixer = null;
    }
    mediaRecorder = null;
  };

  return {
    async start(
      mode: RecordingMode,
      initialScene: CallRecorderSceneSnapshot,
    ): Promise<CallRecorderStartResult> {
      if (!isCallRecordingSupported()) {
        throw new Error(
          'Локальная запись не поддерживается в этом браузере (нет MediaRecorder или Web Audio API).',
        );
      }

      activeMode = mode;
      activeMimeType = pickSupportedMimeType(mode);
      const ext = extensionForMimeType(activeMimeType, mode);
      activeFileName = buildRecordingFilename(mode, ext, initialScene.roomName);
      bytesWritten = 0;
      chunks = [];
      writeChain = Promise.resolve();
      writeFailed = false;
      writableStream = null;
      activeStorageBackend = 'memory-blob';

      // Call showSaveFilePicker IMMEDIATELY inside the user click gesture so
      // Chromium streams chunks straight to disk with zero RAM growth.
      const win = window as WindowWithRecordingApis;
      if (typeof win.showSaveFilePicker === 'function') {
        const mimeBase = (activeMimeType.split(';')[0] ?? '').trim() ||
          (mode === 'video' ? 'video/webm' : 'audio/webm');
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName: activeFileName,
            types: [
              {
                description:
                  mode === 'video'
                    ? 'Видеозапись звонка партии'
                    : 'Аудиозапись звонка партии',
                accept: { [mimeBase]: [`.${ext}`] },
              },
            ],
          });
          if (handle.name && handle.name.trim().length > 0) {
            activeFileName = handle.name.trim();
          }
          writableStream = await handle.createWritable();
          activeStorageBackend = 'file-system';
        } catch (err: unknown) {
          if (isAbortError(err)) {
            return { started: false, cancelled: true };
          }
          // Fall back to in-memory Blob download if picker fails (e.g. iframe / policy)
          writableStream = null;
          activeStorageBackend = 'memory-blob';
        }
      }

      try {
        audioMixer = new CallAudioMixer();
        await audioMixer.ensureRunning();
        audioMixer.syncParticipants(
          initialScene.participants,
          initialScene.participantVolumes,
        );

        const combinedTracks: MediaStreamTrack[] = [
          ...audioMixer.getStream().getAudioTracks(),
        ];

        if (mode === 'video') {
          canvasCompositor = new CallCanvasCompositor(initialScene);
          const videoStream = canvasCompositor.start();
          combinedTracks.unshift(...videoStream.getVideoTracks());
        }

        const combinedStream = new MediaStream(combinedTracks);
        const recorderOptions: MediaRecorderOptions = {
          ...(activeMimeType ? { mimeType: activeMimeType } : {}),
          audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
          ...(mode === 'video'
            ? { videoBitsPerSecond: VIDEO_BITS_PER_SECOND }
            : {}),
        };

        const recorder = new MediaRecorder(combinedStream, recorderOptions);
        mediaRecorder = recorder;
        if (recorder.mimeType) {
          activeMimeType = recorder.mimeType;
        }

        recorder.ondataavailable = (event: BlobEvent) => {
          if (!event.data || event.data.size === 0) {
            return;
          }
          bytesWritten += event.data.size;
          emitProgress();

          if (writableStream) {
            const target = writableStream;
            const blobChunk = event.data;
            writeChain = writeChain.then(async () => {
              if (writeFailed) {
                return;
              }
              try {
                await target.write(blobChunk);
              } catch {
                writeFailed = true;
                callbacks.onError(
                  'Ошибка записи фрагмента на диск. Проверьте свободное место.',
                );
              }
            });
          } else {
            chunks.push(event.data);
          }
        };

        recorder.onerror = () => {
          callbacks.onError(
            'Произошла ошибка MediaRecorder во время локальной записи.',
          );
        };

        startedAtMs = Date.now();
        recorder.start(TIMESLICE_MS);
        emitProgress();

        progressTimer = setInterval(() => {
          emitProgress();
        }, 1_000);

        return {
          started: true,
          fileName: activeFileName,
          storageBackend: activeStorageBackend,
          mimeType: activeMimeType,
        };
      } catch (err: unknown) {
        if (writableStream) {
          await writableStream.close().catch(() => {});
          writableStream = null;
        }
        await cleanupInternals();
        throw err;
      }
    },

    updateScene(scene: CallRecorderSceneSnapshot): void {
      audioMixer?.syncParticipants(scene.participants, scene.participantVolumes);
      canvasCompositor?.updateScene(scene);
    },

    async stop(): Promise<CallRecordingResult | null> {
      if (stoppingPromise) {
        return stoppingPromise;
      }
      const recorder = mediaRecorder;
      if (!recorder) {
        await cleanupInternals();
        return null;
      }

      stoppingPromise = (async () => {
        const stopFinished = new Promise<void>((resolve) => {
          if (recorder.state === 'inactive') {
            resolve();
            return;
          }
          const prevOnStop = recorder.onstop;
          recorder.onstop = (ev) => {
            if (typeof prevOnStop === 'function') {
              prevOnStop.call(recorder, ev);
            }
            resolve();
          };
          try {
            recorder.stop();
          } catch {
            resolve();
          }
        });

        await stopFinished;
        await writeChain;

        const durationSeconds = startedAtMs
          ? Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
          : 0;

        if (writableStream) {
          await writableStream.close().catch(() => {});
          writableStream = null;
        } else if (chunks.length > 0) {
          const finalType =
            activeMimeType ||
            (activeMode === 'video' ? 'video/webm' : 'audio/webm');
          const blob = new Blob(chunks, { type: finalType });
          triggerBlobDownload(blob, activeFileName);
          chunks = [];
        }

        await cleanupInternals();

        const result: CallRecordingResult = {
          fileName: activeFileName,
          mode: activeMode,
          durationSeconds,
          bytesWritten,
          storageBackend: activeStorageBackend,
          mimeType: activeMimeType,
        };

        startedAtMs = 0;
        stoppingPromise = null;
        return result;
      })();

      return stoppingPromise;
    },
  };
}

let recorderFactory: CallRecorderFactory = createDefaultCallRecorder;

export function createCallRecorder(
  callbacks: CallRecorderCallbacks,
): CallRecorderInstance {
  return recorderFactory(callbacks);
}

/**
 * Allows Vitest UI tests to inject a deterministic in-memory recorder
 * without mocking module graphs.
 */
export function setCallRecorderFactory(
  factory: CallRecorderFactory | null,
): void {
  recorderFactory = factory ?? createDefaultCallRecorder;
}
