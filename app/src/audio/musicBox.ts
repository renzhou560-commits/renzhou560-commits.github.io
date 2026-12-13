interface NoteStep { midi: number | null; beats: number; harmony?: number; }

const MELODY: NoteStep[] = [
  { midi: 60, beats: 1 }, { midi: 65, beats: 1, harmony: 53 }, { midi: 65, beats: 0.5 }, { midi: 67, beats: 0.5 },
  { midi: 65, beats: 0.5 }, { midi: 64, beats: 0.5 }, { midi: 62, beats: 1, harmony: 50 }, { midi: 62, beats: 1 },
  { midi: 62, beats: 1 }, { midi: 67, beats: 1, harmony: 55 }, { midi: 67, beats: 0.5 }, { midi: 69, beats: 0.5 },
  { midi: 67, beats: 0.5 }, { midi: 65, beats: 0.5 }, { midi: 64, beats: 1, harmony: 52 }, { midi: 60, beats: 1 },
  { midi: 60, beats: 1 }, { midi: 69, beats: 1, harmony: 57 }, { midi: 69, beats: 0.5 }, { midi: 70, beats: 0.5 },
  { midi: 69, beats: 0.5 }, { midi: 67, beats: 0.5 }, { midi: 65, beats: 1, harmony: 53 }, { midi: 62, beats: 1 },
  { midi: 60, beats: 0.5 }, { midi: 60, beats: 0.5 }, { midi: 62, beats: 1, harmony: 55 }, { midi: 67, beats: 1 },
  { midi: 64, beats: 1, harmony: 52 }, { midi: 65, beats: 2.5, harmony: 53 }, { midi: null, beats: 0.5 },
  { midi: 67, beats: 1.5, harmony: 55 }, { midi: 69, beats: 0.5 }, { midi: 67, beats: 1 }, { midi: 64, beats: 3, harmony: 52 },
  { midi: 67, beats: 1.5, harmony: 55 }, { midi: 69, beats: 0.5 }, { midi: 67, beats: 1 }, { midi: 64, beats: 3, harmony: 52 },
  { midi: 74, beats: 2, harmony: 55 }, { midi: 74, beats: 1 }, { midi: 71, beats: 3, harmony: 55 },
  { midi: 72, beats: 2, harmony: 52 }, { midi: 72, beats: 1 }, { midi: 67, beats: 3, harmony: 52 }, { midi: null, beats: 1 },
];

function midiToFreq(midi: number): number { return 440 * Math.pow(2, (midi - 69) / 12); }

export class ChristmasMusicBox {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private feedbackGain: GainNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private isPlaying = false;
  private timerId: number | null = null;
  private stepIndex = 0;
  private customUrl?: string;

  constructor(customBgmUrl?: string) { this.customUrl = customBgmUrl; }
  get playing(): boolean { return this.isPlaying; }

  async toggle(): Promise<boolean> {
    if (this.isPlaying) { this.stop(); return false; }
    await this.start();
    return this.isPlaying;
  }

  async start(): Promise<void> {
    if (this.isPlaying) return;
    if (this.customUrl) {
      try {
        if (!this.audioEl) { this.audioEl = new Audio(this.customUrl); this.audioEl.loop = true; this.audioEl.volume = 0.55; }
        await this.audioEl.play();
        this.isPlaying = true;
        return;
      } catch { /* fallback */ }
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.24;
      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.34;
      this.feedbackGain = this.ctx.createGain();
      this.feedbackGain.gain.value = 0.28;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2600;
      this.delayNode.connect(delayFilter);
      delayFilter.connect(this.feedbackGain);
      this.feedbackGain.connect(this.delayNode);
      delayFilter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.isPlaying = true;
    this.scheduleNext();
  }

  stop(): void {
    this.isPlaying = false;
    if (this.timerId !== null) { window.clearTimeout(this.timerId); this.timerId = null; }
    if (this.audioEl) this.audioEl.pause();
  }

  private scheduleNext(): void {
    if (!this.isPlaying || !this.ctx || !this.masterGain || !this.delayNode) return;
    const step = MELODY[this.stepIndex % MELODY.length];
    this.stepIndex = (this.stepIndex + 1) % MELODY.length;
    const dur = step.beats * 0.48;
    if (step.midi !== null) {
      this.triggerBellNote(midiToFreq(step.midi + 12), dur * 1.6, 0.36);
      if (step.harmony !== undefined) this.triggerBellNote(midiToFreq(step.harmony), dur * 2.1, 0.16);
    }
    this.timerId = window.setTimeout(() => this.scheduleNext(), dur * 1000);
  }

  private triggerBellNote(freq: number, duration: number, peakGain: number): void {
    if (!this.ctx || !this.masterGain || !this.delayNode) return;
    const now = this.ctx.currentTime;
    const oscMain = this.ctx.createOscillator();
    const oscOver = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();
    const overGain = this.ctx.createGain();
    oscMain.type = 'sine'; oscMain.frequency.setValueAtTime(freq, now);
    oscOver.type = 'triangle'; oscOver.frequency.setValueAtTime(freq * 2, now);
    overGain.gain.setValueAtTime(0.16, now);
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(peakGain, now + 0.018);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(0.4, duration));
    oscMain.connect(noteGain); oscOver.connect(overGain); overGain.connect(noteGain);
    noteGain.connect(this.masterGain); noteGain.connect(this.delayNode);
    oscMain.start(now); oscOver.start(now);
    const stopAt = now + Math.max(0.45, duration) + 0.05;
    oscMain.stop(stopAt); oscOver.stop(stopAt);
  }
}
