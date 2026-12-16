let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        audioCtx = new AudioCtxClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freq: number, type: OscillatorType, durationSec: number, delaySec = 0, gainLevel = 0.08): void {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const startTime = ctx.currentTime + delaySec;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(gainLevel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec);
  } catch {
    // Ignore audio failure
  }
}

export function playStationChime(): void {
  playTone(440, 'sine', 0.05, 0, 0.04);
}

export function playDepartureChime(): void {
  playTone(587.33, 'triangle', 0.22, 0, 0.09);
  playTone(880, 'triangle', 0.35, 0.16, 0.08);
}

export function playArrivalChime(): void {
  playTone(523.25, 'triangle', 0.18, 0, 0.07);
  playTone(659.25, 'triangle', 0.18, 0.12, 0.07);
  playTone(783.99, 'triangle', 0.32, 0.24, 0.08);
}


export function toggleSound() { return soundEnabled = !soundEnabled; }
