import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { MEDIAPIPE_MODEL_CDNS, MEDIAPIPE_MODEL_LOCAL, MEDIAPIPE_WASM_CDN, MEDIAPIPE_WASM_LOCAL } from '../config';
import type { GestureType, HandTrackingFrame } from '../types';

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number { return Math.hypot(a.x - b.x, a.y - b.y); }

export function classifyGesture(lm: NormalizedLandmark[]): { gesture: GestureType; pinchRatio: number } {
  const wrist = lm[0];
  const palmSize = Math.max(dist2D(wrist, lm[9]), 0.04);
  const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;
  const isFingerExtended = (tipIdx: number, pipIdx: number, factor = 1.12) =>
    dist2D(lm[tipIdx], wrist) > dist2D(lm[pipIdx], wrist) * factor;
  const indexExt = isFingerExtended(8, 6);
  const middleExt = isFingerExtended(12, 10);
  const ringExt = isFingerExtended(16, 14);
  const pinkyExt = isFingerExtended(20, 18);
  const extendedCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
  const otherThreeExt = [middleExt, ringExt, pinkyExt].filter(Boolean).length;
  if (pinchRatio < 0.36 && (otherThreeExt >= 1 || dist2D(lm[12], wrist) > dist2D(lm[10], wrist) * 1.02)) return { gesture: 'PINCH', pinchRatio };
  if (extendedCount === 0 && dist2D(lm[8], wrist) < palmSize * 1.45) return { gesture: 'FIST', pinchRatio };
  if (extendedCount >= 3 && pinchRatio > 0.4) return { gesture: 'OPEN_PALM', pinchRatio };
  return { gesture: 'NONE', pinchRatio };
}

export function formatCameraError(err: unknown): string {
  if (!window.isSecureContext) return '浏览器要求用 HTTPS 或 localhost 才能开摄像头';
  if (!navigator.mediaDevices?.getUserMedia) return '当前浏览器不支持摄像头接口，请换 Chrome / Edge / Safari 打开';
  const domErr = err as { name?: string; message?: string } | null;
  const name = domErr?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return '摄像头权限未开启：请点浏览器地址栏左侧图标允许摄像头，再点右侧重开';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '未检测到可用摄像头，请确认摄像头已连接';
  if (name === 'NotReadableError' || name === 'TrackStartError') return '摄像头正被其他软件或标签页占用，关闭后点重试即可';
  return domErr?.message ? `摄像头开启失败：${domErr.message}` : '摄像头暂时无法打开';
}

export interface HandTrackerCallbacks {
  onFrame: (frame: HandTrackingFrame) => void;
  onStableGesture: (gesture: GestureType) => void;
  onStatus?: (message: string) => void;
}

export class HandTracker {
  private videoEl: HTMLVideoElement;
  private canvasEl: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: HandTrackerCallbacks;
  private landmarker: HandLandmarker | null = null;
  private modelPromise: Promise<void> | null = null;
  private stream: MediaStream | null = null;
  private running = false;
  private rafId = 0;
  private lastInferTime = 0;
  private lastVideoTime = -1;
  private candidateGesture: GestureType = 'NONE';
  private candidateFrames = 0;
  private stableGesture: GestureType = 'NONE';
  private smoothX = 0;
  private smoothY = 0;

  constructor(videoEl: HTMLVideoElement, canvasEl: HTMLCanvasElement, callbacks: HandTrackerCallbacks) {
    this.videoEl = videoEl; this.canvasEl = canvasEl; this.ctx = canvasEl.getContext('2d')!; this.callbacks = callbacks;
  }

  get active(): boolean { return this.running; }

  private ensureModelLoaded(): Promise<void> {
    if (this.landmarker) return Promise.resolve();
    if (this.modelPromise) return this.modelPromise;
    this.modelPromise = (async () => {
      let vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
      try { vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_LOCAL); }
      catch { vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN); }
      const modelCandidates = [MEDIAPIPE_MODEL_LOCAL, ...MEDIAPIPE_MODEL_CDNS];
      let lastError: unknown = null;
      for (const modelUrl of modelCandidates) {
        for (const delegate of ['GPU', 'CPU'] as const) {
          try {
            this.landmarker = await HandLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: modelUrl, delegate },
              runningMode: 'VIDEO', numHands: 1,
              minHandDetectionConfidence: 0.52, minHandPresenceConfidence: 0.48, minTrackingConfidence: 0.48,
            });
            return;
          } catch (err) { lastError = err; }
        }
      }
      this.modelPromise = null;
      throw lastError ?? new Error('手势模型加载失败');
    })();
    return this.modelPromise;
  }

  private async acquireCameraStream(): Promise<MediaStream> {
    const constraintList: MediaStreamConstraints[] = [
      { video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false },
    ];
    let lastErr: unknown = null;
    for (const constraints of constraintList) {
      try { return await navigator.mediaDevices.getUserMedia(constraints); }
      catch (err) {
        lastErr = err;
        const name = (err as { name?: string })?.name;
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'NotReadableError' || name === 'NotFoundError') throw err;
      }
    }
    throw lastErr;
  }

  async start(): Promise<void> {
    if (this.running) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error(formatCameraError(null));
    this.callbacks.onStatus?.('正在开启摄像头...');
    const modelTask = this.ensureModelLoaded();
    try { this.stream = await this.acquireCameraStream(); }
    catch (err) { throw new Error(formatCameraError(err)); }
    this.videoEl.srcObject = this.stream;
    this.videoEl.muted = true; this.videoEl.playsInline = true;
    await this.videoEl.play();
    this.canvasEl.width = this.videoEl.videoWidth || 320;
    this.canvasEl.height = this.videoEl.videoHeight || 240;
    if (!this.landmarker) this.callbacks.onStatus?.('摄像头已开，正在载入手势识别...');
    try { await modelTask; } catch (err) { this.stop(); throw err; }
    this.running = true; this.candidateGesture = 'NONE'; this.candidateFrames = 0; this.stableGesture = 'NONE'; this.lastVideoTime = -1;
    this.callbacks.onStatus?.('请把手伸到镜头前');
    this.loop();
  }

  stop(): void {
    this.running = false; cancelAnimationFrame(this.rafId);
    if (this.stream) { for (const t of this.stream.getTracks()) t.stop(); this.stream = null; }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this.callbacks.onFrame({ detected: false, gesture: 'NONE', handX: 0, handY: 0, pinchRatio: 1 });
  }

  private loop = (): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);
    const now = performance.now();
    if (now - this.lastInferTime < 38 || !this.landmarker || this.videoEl.readyState < 2 || this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastInferTime = now; this.lastVideoTime = this.videoEl.currentTime;
    const result = this.landmarker.detectForVideo(this.videoEl, now);
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    if (!result.landmarks || result.landmarks.length === 0) {
      this.candidateFrames = 0; this.candidateGesture = 'NONE';
      this.callbacks.onFrame({ detected: false, gesture: 'NONE', handX: this.smoothX, handY: this.smoothY, pinchRatio: 1 });
      return;
    }
    const lm = result.landmarks[0];
    const { gesture, pinchRatio } = classifyGesture(lm);
    this.smoothX += (Math.max(-1, Math.min(1, (0.5 - lm[9].x) * 2.2)) - this.smoothX) * 0.28;
    this.smoothY += (Math.max(-1, Math.min(1, (0.5 - lm[9].y) * 2.0)) - this.smoothY) * 0.28;
    this.drawHandOverlay(lm, gesture);
    if (gesture !== 'NONE') {
      if (gesture === this.candidateGesture) this.candidateFrames++;
      else { this.candidateGesture = gesture; this.candidateFrames = 1; }
      if (this.candidateFrames >= 5 && gesture !== this.stableGesture) {
        this.stableGesture = gesture;
        this.callbacks.onStableGesture(gesture);
      }
    } else { this.candidateFrames = 0; }
    this.callbacks.onFrame({ detected: true, gesture, handX: this.smoothX, handY: this.smoothY, pinchRatio });
  };

  private drawHandOverlay(lm: NormalizedLandmark[], gesture: GestureType): void {
    const w = this.canvasEl.width; const h = this.canvasEl.height; const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = gesture === 'PINCH' ? 'rgba(255, 215, 120, 0.92)' : gesture === 'FIST' ? 'rgba(255, 138, 138, 0.85)' : 'rgba(77, 242, 197, 0.85)';
    ctx.lineWidth = 2; ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) { ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); }
    ctx.stroke();
    for (let i = 0; i < lm.length; i++) {
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.fillStyle = isTip ? '#fff1c7' : '#6cf5d0';
      ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, isTip ? 3.2 : 2.1, 0, Math.PI * 2); ctx.fill();
    }
    if (gesture === 'PINCH') {
      ctx.strokeStyle = '#ffe599'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(((lm[4].x + lm[8].x) * 0.5) * w, ((lm[4].y + lm[8].y) * 0.5) * h, 10, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}
