// Reglas puras de Reflex Arena (sin React) para poder probarlas.

export type Mode = 'classic' | 'speed' | 'survival'

export const MODES: Record<Mode, { name: string; tagline: string; rule: string }> = {
  classic: { name: 'Classic', tagline: '5 rondas · menor promedio gana', rule: 'Cinco rondas. Espera ¡YA! y toca el objetivo.' },
  speed: { name: 'Speed', tagline: '30 segundos · máxima puntuación', rule: 'Todos los objetivos que puedas en 30 s.' },
  survival: { name: 'Survival', tagline: '3 vidas · cada vez más difícil', rule: 'Cada ronda es más rápida. Pierdes con 3 errores.' },
}

export const CLASSIC_ROUNDS = 5
export const SPEED_SECONDS = 30
export const SURVIVAL_LIVES = 3

export type Outcome = 'hit' | 'false' | 'miss' | 'slow'
export type RoundResult = { kind: Outcome; ms: number | null; points: number; bonus?: string; combo: number }

/** Dificultad 0..1 según modo y ronda. */
export function difficulty(mode: Mode, round: number): number {
  if (mode === 'classic') return Math.min(1, round / (CLASSIC_ROUNDS - 1))
  if (mode === 'speed') return Math.min(1, round / 25)
  return Math.min(1, round / 14)
}

/** Rango de espera antes de ¡YA! (ms). */
export function delayRange(mode: Mode, d: number): [number, number] {
  if (mode === 'speed') return [300 - 100 * d, 1000 - 400 * d]
  return [1200 - 500 * d, 3600 - 1600 * d]
}

/** Tiempo máximo para tocar tras ¡YA! antes de contar como lento. */
export function timeLimit(mode: Mode, d: number): number {
  if (mode === 'classic') return 2000
  if (mode === 'speed') return 1200 - 400 * d
  return 1100 - 600 * d
}

/** Diámetro del objetivo en px, adaptado al ancho del área. */
export function targetSize(d: number, arenaMin: number): number {
  const max = Math.min(170, arenaMin * 0.55)
  const min = Math.min(72, max)
  return Math.round(max - (max - min) * d)
}

export function multiplier(combo: number): number {
  // combo 1 → 1×, 2-3 → 1.5×, 4-5 → 2×, ... hasta 4×
  return Math.min(4, 1 + Math.floor(combo / 2) * 0.5)
}

export function bonusFor(ms: number): { label?: string; points: number } {
  if (ms < 180) return { label: 'PERFECTO', points: 300 }
  if (ms < 230) return { label: 'RELÁMPAGO', points: 150 }
  if (ms < 280) return { label: 'RÁPIDO', points: 50 }
  return { points: 0 }
}

export const PENALTY: Record<Exclude<Outcome, 'hit'>, number> = { false: -150, miss: -100, slow: -50 }

export function scoreHit(ms: number, comboBefore: number): RoundResult {
  const combo = comboBefore + 1
  const base = Math.max(100, 1200 - ms)
  const b = bonusFor(ms)
  return { kind: 'hit', ms, combo, points: Math.round(base * multiplier(combo)) + b.points, bonus: b.label }
}

export function scoreError(kind: Exclude<Outcome, 'hit'>): RoundResult {
  return { kind, ms: null, combo: 0, points: PENALTY[kind] }
}

export type Summary = {
  score: number
  hits: number
  errors: number
  avg: number | null
  best: number | null
  maxCombo: number
  accuracy: number
}

export function summarize(results: RoundResult[]): Summary {
  const times = results.filter((r) => r.kind === 'hit').map((r) => r.ms as number)
  const score = results.reduce((a, r) => a + r.points, 0)
  return {
    score,
    hits: times.length,
    errors: results.length - times.length,
    avg: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    best: times.length ? Math.min(...times) : null,
    maxCombo: results.reduce((m, r) => Math.max(m, r.combo), 0),
    accuracy: results.length ? Math.round((times.length / results.length) * 100) : 0,
  }
}

/** ¿Es mejor la partida a que la b para este modo? */
export function isBetter(mode: Mode, a: Summary, prev: { avg: number | null; score: number } | null): boolean {
  if (!prev) return a.hits > 0
  if (mode === 'classic') return a.avg !== null && (prev.avg === null || a.avg < prev.avg)
  return a.score > prev.score
}
