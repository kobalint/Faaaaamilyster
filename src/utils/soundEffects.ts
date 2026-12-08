import { getAppPrefs } from '../services/storage';

let audioCtx: AudioContext | null = null;
let demoLoopTimer: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function isMuted(): boolean {
  return getAppPrefs().sfxMuted;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14,
  delaySec = 0
): void {
  if (isMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playCardFlip(): void {
  playTone(320, 0.08, 'triangle', 0.1, 0);
  playTone(520, 0.1, 'triangle', 0.1, 0.05);
}

export function playSuccessChime(): void {
  playTone(523.25, 0.14, 'triangle', 0.14, 0);
  playTone(659.25, 0.14, 'triangle', 0.14, 0.09);
  playTone(783.99, 0.28, 'sine', 0.16, 0.18);
}

export function playWrongBuzz(): void {
  playTone(220, 0.18, 'sawtooth', 0.08, 0);
  playTone(175, 0.28, 'sawtooth', 0.08, 0.14);
}

export function playStealAlert(): void {
  playTone(587.33, 0.1, 'square', 0.07, 0);
  playTone(880, 0.18, 'triangle', 0.12, 0.08);
}

export function playVictoryFanfare(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, idx === notes.length - 1 ? 0.45 : 0.14, 'triangle', 0.15, idx * 0.11);
  });
}

/**
 * Short bright rising chime when it becomes the active player's turn.
 */
export function playYourTurnAlert(): void {
  const notes = [587.33, 739.99, 880.0, 1174.66];
  notes.forEach((n, idx) => {
    playTone(
      n,
      idx === notes.length - 1 ? 0.28 : 0.1,
      idx === notes.length - 1 ? 'sine' : 'triangle',
      0.13,
      idx * 0.065
    );
  });
}

// Gentle synth groove loop for Demo Mode so players hear something fun even without Spotify
export function startDemoSynthGroove(seedNumber: number): void {
  stopDemoSynthGroove();
  if (typeof window === 'undefined' || isMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const scales = [
    [261.63, 311.13, 349.23, 392.0, 466.16],
    [220.0, 261.63, 293.66, 329.63, 392.0],
    [293.66, 349.23, 392.0, 440.0, 523.25],
  ];
  const scale = scales[Math.abs(seedNumber) % scales.length];
  let step = 0;

  const tick = () => {
    if (isMuted()) {
      stopDemoSynthGroove();
      return;
    }
    const note = scale[(step + (seedNumber % 3)) % scale.length];
    playTone(note, 0.26, 'triangle', 0.06, 0);
    if (step % 2 === 0) {
      playTone(note / 2, 0.32, 'sine', 0.07, 0);
    }
    step += 1;
  };

  tick();
  demoLoopTimer = window.setInterval(tick, 340);
}

export function playTimerTick(urgent = false): void {
  playTone(urgent ? 987.77 : 740, 0.055, 'triangle', urgent ? 0.1 : 0.06, 0);
}

export function stopDemoSynthGroove(): void {
  if (demoLoopTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(demoLoopTimer);
    demoLoopTimer = null;
  }
}
