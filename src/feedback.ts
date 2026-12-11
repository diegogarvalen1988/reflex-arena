// Sonidos generados con Web Audio API (sin archivos) y vibración opcional.

const LS_SOUND = 'reflex-arena:sound'
const LS_HAPTIC = 'reflex-arena:haptic'

export const prefs = {
  sound: localStorage.getItem(LS_SOUND) !== 'off',
  haptic: localStorage.getItem(LS_HAPTIC) !== 'off',
}

export const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator

export function setSound(on: boolean) {
  prefs.sound = on
  localStorage.setItem(LS_SOUND, on ? 'on' : 'off')
  if (on) unlockAudio()
}
export function setHaptic(on: boolean) {
  prefs.haptic = on
  localStorage.setItem(LS_HAPTIC, on ? 'on' : 'off')
}

let ctx: AudioContext | null = null

/** Llamar dentro de un gesto del usuario (iOS exige esto). */
export function unlockAudio() {
  if (!prefs.sound) return
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AC()
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.18, at = 0, slideTo?: number) {
  if (!prefs.sound || !ctx) return
  const t0 = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

function buzz(pattern: number | number[]) {
  if (prefs.haptic && canVibrate) {
    try {
      navigator.vibrate(pattern)
    } catch {
      /* ignorar */
    }
  }
}

export const sfx = {
  tick() {
    tone(660, 0.09, 'square', 0.08)
  },
  go() {
    tone(1320, 0.12, 'square', 0.1)
  },
  hit(combo: number) {
    const f = 700 * Math.pow(1.06, Math.min(combo, 12))
    tone(f, 0.08, 'triangle', 0.2, 0, f * 1.5)
    buzz(15)
  },
  combo(combo: number) {
    const base = 520 + Math.min(combo, 10) * 30
    ;[0, 0.06, 0.12].forEach((t, i) => tone(base * [1, 1.25, 1.5][i], 0.1, 'triangle', 0.14, t))
  },
  error() {
    tone(220, 0.25, 'sawtooth', 0.14, 0, 90)
    buzz([60, 40, 60])
  },
  win() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.16, i * 0.1))
    buzz([30, 50, 30, 50, 80])
  },
}
