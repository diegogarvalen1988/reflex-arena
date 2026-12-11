// Categorías de rendimiento y logros (guardados en este dispositivo).
import type { Mode, RoundResult, Summary } from './engine'

export type Tier = { id: string; name: string; color: string; maxAvg: number }

// Basado en el tiempo de reacción promedio (ms). Menor es mejor.
export const TIERS: Tier[] = [
  { id: 'diamond', name: 'Diamond', color: '#9ad8ff', maxAvg: 220 },
  { id: 'platinum', name: 'Platinum', color: '#7ff6e0', maxAvg: 260 },
  { id: 'gold', name: 'Gold', color: '#ffd54a', maxAvg: 310 },
  { id: 'silver', name: 'Silver', color: '#c9d2e3', maxAvg: 380 },
  { id: 'bronze', name: 'Bronze', color: '#e09a5a', maxAvg: Infinity },
]

export function tierFor(avg: number | null): Tier | null {
  if (avg === null) return null
  return TIERS.find((t) => avg < t.maxAvg) ?? TIERS[TIERS.length - 1]
}

/** Siguiente categoría y cuántos ms faltan para alcanzarla. */
export function nextTier(avg: number | null): { tier: Tier; gap: number; progress: number } | null {
  const cur = tierFor(avg)
  if (!cur || avg === null) return null
  const i = TIERS.indexOf(cur)
  if (i === 0) return null
  const next = TIERS[i - 1]
  const floor = Number.isFinite(cur.maxAvg) ? cur.maxAvg : next.maxAvg + 150
  const progress = Math.max(0, Math.min(1, (floor - avg) / (floor - next.maxAvg)))
  return { tier: next, gap: Math.max(1, Math.ceil(avg - next.maxAvg + 1)), progress }
}

export type Ctx = {
  mode: Mode
  s: Summary
  results: RoundResult[]
  newRecord: boolean
  wonChallenge: boolean
}

export type Achievement = { id: string; icon: string; name: string; desc: string; test: (c: Ctx) => boolean }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: '🎮', name: 'Primer paso', desc: 'Completa una partida con al menos un acierto', test: (c) => c.s.hits > 0 },
  { id: 'sub250', icon: '⚡', name: 'Relámpago', desc: 'Una reacción bajo 250 ms', test: (c) => (c.s.best ?? 9e9) < 250 },
  { id: 'sub200', icon: '🧠', name: 'Sobrehumano', desc: 'Una reacción bajo 200 ms', test: (c) => (c.s.best ?? 9e9) < 200 },
  { id: 'gold', icon: '🥇', name: 'Nivel Gold', desc: 'Promedio bajo 310 ms con 5+ aciertos', test: (c) => c.s.hits >= 5 && (c.s.avg ?? 9e9) < 310 },
  { id: 'diamond', icon: '💎', name: 'Nivel Diamond', desc: 'Promedio bajo 220 ms con 5+ aciertos', test: (c) => c.s.hits >= 5 && (c.s.avg ?? 9e9) < 220 },
  { id: 'accuracy', icon: '🎯', name: 'Precisión total', desc: '100% de precisión en 5+ rondas', test: (c) => c.results.length >= 5 && c.s.accuracy === 100 },
  { id: 'combo5', icon: '🔥', name: 'En racha', desc: 'Combo de 5', test: (c) => c.s.maxCombo >= 5 },
  { id: 'combo12', icon: '🌋', name: 'Imparable', desc: 'Combo de 12', test: (c) => c.s.maxCombo >= 12 },
  { id: 'perfect3', icon: '✨', name: 'Triple perfecto', desc: '3 bonus PERFECTO en una partida', test: (c) => c.results.filter((r) => r.bonus === 'PERFECTO').length >= 3 },
  { id: 'survivor', icon: '🛡️', name: 'Superviviente', desc: 'Llega a la ronda 12 en Survival', test: (c) => c.mode === 'survival' && c.results.length >= 12 },
  { id: 'speedster', icon: '🏎️', name: 'Velocista', desc: '15 aciertos en Speed', test: (c) => c.mode === 'speed' && c.s.hits >= 15 },
  { id: 'daily', icon: '☀️', name: 'Cita diaria', desc: 'Completa un desafío diario', test: (c) => c.mode === 'daily' && c.s.hits > 0 },
  { id: 'record', icon: '📈', name: 'Rompe récords', desc: 'Supera tu propio récord', test: (c) => c.newRecord },
  { id: 'rival', icon: '⚔️', name: 'Retador vencido', desc: 'Gana un desafío de un amigo', test: (c) => c.wonChallenge },
]

const LS_ACH = 'reflex-arena:achievements'

export function unlocked(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(LS_ACH) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

/** Evalúa la partida, guarda los logros nuevos y los devuelve. */
export function evaluate(c: Ctx): Achievement[] {
  const have = unlocked()
  const fresh = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.test(c))
  if (fresh.length) {
    fresh.forEach((a) => have.add(a.id))
    localStorage.setItem(LS_ACH, JSON.stringify([...have]))
  }
  return fresh
}
