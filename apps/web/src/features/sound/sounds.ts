'use client';

// Синтезированные звуки ходов «Зала Мастера» (Web Audio API, без внешних файлов).
import { useSettings } from '@/features/settings/settingsStore';

export type ChessSoundKind = 'move' | 'capture' | 'check' | 'mate' | 'castle';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Короткий деревянный/каменный щелчок (ход, взятие, рокировка) или металлический акцент (шах, мат). */
export function playChessSound(kind: ChessSoundKind): void {
  if (!useSettings.getState().sound) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const tone = (
    freq: number,
    endFreq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    offset = 0,
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + offset);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + offset + duration);
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.linearRampToValueAtTime(gainPeak, now + offset + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + duration + 0.01);
  };

  if (kind === 'move') {
    tone(220, 95, 0.065, 0.16, 'triangle');
  } else if (kind === 'capture') {
    tone(175, 65, 0.09, 0.24, 'sawtooth');
    tone(320, 120, 0.05, 0.12, 'triangle', 0.01);
  } else if (kind === 'castle') {
    tone(220, 95, 0.06, 0.15, 'triangle', 0);
    tone(250, 110, 0.06, 0.14, 'triangle', 0.085);
  } else if (kind === 'check') {
    tone(520, 390, 0.16, 0.16, 'sine', 0);
    tone(780, 620, 0.14, 0.1, 'triangle', 0.03);
  } else if (kind === 'mate') {
    tone(330, 328, 0.35, 0.15, 'triangle', 0);
    tone(495, 492, 0.4, 0.12, 'sine', 0.07);
    tone(660, 655, 0.48, 0.12, 'sine', 0.14);
  }
}
