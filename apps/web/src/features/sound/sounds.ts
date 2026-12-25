'use client';

// Мультяшные синтезированные звуки «Фабрики монстров» (Web Audio API, без внешних файлов).
import type { ReactionId } from '@chess/contract';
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

/** Проигрывает короткий фильтрованный «чпок/пуф» из шума (для мультяшного взятия). */
function playNoisePop(ctx: AudioContext, now: number, offset: number, duration: number, freq: number, gainPeak: number): void {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, now + offset);
  filter.Q.setValueAtTime(1.8, now + offset);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now + offset);
  gain.gain.linearRampToValueAtTime(gainPeak, now + offset + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start(now + offset);
  src.stop(now + offset + duration + 0.01);
}

/** Прыгучий мультяшный тон с промежуточным питч-бендом (boing / pop). */
function playBouncyTone(
  ctx: AudioContext,
  now: number,
  freqs: readonly [number, number, number?],
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  offset = 0,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = now + offset;
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freqs[0]), t0);
  if (freqs[2] !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqs[1]), t0 + duration * 0.42);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqs[2]), t0 + duration);
  } else {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqs[1]), t0 + duration);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.01, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.015);
}

/** Мультяшные звуки ходов: мягкий поп, сочный чпок взятия, двойной хоп рокировки, боинг-тревога шаха, фанфара мата. */
export function playChessSound(kind: ChessSoundKind): void {
  if (!useSettings.getState().sound) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Лёгкий разброс высоты ±4%, чтобы последовательные ходы звучали живо, а не роботно.
  const jitter = 0.96 + Math.random() * 0.08;

  if (kind === 'move') {
    // Мягкий пузырьковый «поп-блоп» вверх и обратно.
    playBouncyTone(ctx, now, [310 * jitter, 580 * jitter, 410 * jitter], 0.085, 0.2, 'sine', 0);
    playBouncyTone(ctx, now, [820 * jitter, 1280 * jitter], 0.032, 0.055, 'triangle', 0.006);
  } else if (kind === 'capture') {
    // Сочный мультяшный «чпок-боинг!» — как будто монстр весело съел фигуру.
    playBouncyTone(ctx, now, [220 * jitter, 690 * jitter, 175 * jitter], 0.13, 0.26, 'sine', 0);
    playBouncyTone(ctx, now, [540 * jitter, 980 * jitter, 760 * jitter], 0.09, 0.13, 'triangle', 0.028);
    playNoisePop(ctx, now, 0.004, 0.055, 1350, 0.14);
  } else if (kind === 'castle') {
    // Двойной игривый «хоп-хоп!» с лёгким звоном.
    playBouncyTone(ctx, now, [300 * jitter, 540 * jitter, 400 * jitter], 0.075, 0.18, 'sine', 0);
    playBouncyTone(ctx, now, [430 * jitter, 760 * jitter, 580 * jitter], 0.09, 0.2, 'sine', 0.085);
    playBouncyTone(ctx, now, [980 * jitter, 1320 * jitter], 0.06, 0.07, 'triangle', 0.12);
  } else if (kind === 'check') {
    // Мультяшное «ой-ой!» — пружинистый двойной сигнал.
    playBouncyTone(ctx, now, [587, 840, 660], 0.11, 0.2, 'triangle', 0);
    playBouncyTone(ctx, now, [880, 1175, 988], 0.16, 0.18, 'sine', 0.075);
  } else if (kind === 'mate') {
    // Весёлая аркадная фанфара «та-да-да-дааам!».
    playBouncyTone(ctx, now, [523, 554, 523], 0.11, 0.18, 'triangle', 0);
    playBouncyTone(ctx, now, [659, 698, 659], 0.11, 0.18, 'triangle', 0.095);
    playBouncyTone(ctx, now, [784, 830, 784], 0.12, 0.2, 'triangle', 0.19);
    playBouncyTone(ctx, now, [1047, 1080, 1047], 0.42, 0.22, 'sine', 0.29);
    playBouncyTone(ctx, now, [523, 523], 0.42, 0.12, 'triangle', 0.29);
    playBouncyTone(ctx, now, [784, 784], 0.38, 0.1, 'sine', 0.31);
  }
}

/** Эмоции в партии (CHE-254), каждая не длиннее 0,5 с: тёплое «динь-динь», восхищённое «у-у-ух!», сползающее «уа-уа». */
export function playEmoteSound(code: ReactionId): void {
  if (!useSettings.getState().sound) return;
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  if (code === 'gl') {
    playBouncyTone(ctx, now, [659, 698, 659], 0.16, 0.2, 'triangle', 0);
    playBouncyTone(ctx, now, [988, 1047, 988], 0.3, 0.2, 'sine', 0.12);
    playBouncyTone(ctx, now, [1976, 1976], 0.2, 0.05, 'sine', 0.14);
  } else if (code === 'wow') {
    playBouncyTone(ctx, now, [294, 1175, 784], 0.42, 0.22, 'sine', 0);
    playBouncyTone(ctx, now, [588, 2350, 1568], 0.36, 0.05, 'triangle', 0.02);
    playBouncyTone(ctx, now, [1568, 2093], 0.12, 0.09, 'sine', 0.32);
  } else {
    playBouncyTone(ctx, now, [494, 523, 392], 0.17, 0.22, 'triangle', 0);
    playBouncyTone(ctx, now, [370, 392, 185], 0.28, 0.24, 'triangle', 0.18);
  }
}

/** Друг зовёт на партию: «тук-тук-динь». */
export function playChallengeSound(): void {
  if (!useSettings.getState().sound) return;
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  playBouncyTone(ctx, now, [440, 660, 554], 0.1, 0.18, 'triangle', 0);
  playBouncyTone(ctx, now, [554, 830, 659], 0.1, 0.18, 'triangle', 0.13);
  playBouncyTone(ctx, now, [880, 1109], 0.28, 0.16, 'sine', 0.27);
}

/** Игривый звук «дзинь-дзинь!» при получении мозгов в магазине. */
export function playCoinSound(): void {
  if (!useSettings.getState().sound) return;
  const ctx = getContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  playBouncyTone(ctx, now, [988, 1319], 0.09, 0.16, 'sine', 0);
  playBouncyTone(ctx, now, [1319, 1760], 0.18, 0.18, 'sine', 0.075);
}
