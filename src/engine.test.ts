import { describe, expect, it } from 'vitest'
import { dailyPlan, delayRange, difficulty, isBetter, multiplier, scoreError, scoreHit, summarize, targetSize, timeLimit } from './engine'

describe('engine', () => {
  it('dificultad sube entre rondas y se acota', () => {
    expect(difficulty('classic', 0)).toBe(0)
    expect(difficulty('classic', 4)).toBe(1)
    expect(difficulty('survival', 100)).toBe(1)
    expect(delayRange('classic', 1)[1]).toBeLessThan(delayRange('classic', 0)[1])
    expect(timeLimit('survival', 1)).toBeLessThan(timeLimit('survival', 0))
    expect(targetSize(1, 400)).toBeLessThan(targetSize(0, 400))
  })
  it('multiplicador crece con el combo hasta 4x', () => {
    expect(multiplier(1)).toBe(1)
    expect(multiplier(2)).toBe(1.5)
    expect(multiplier(4)).toBe(2)
    expect(multiplier(50)).toBe(4)
  })
  it('acierto puntúa con combo y bonus', () => {
    const r = scoreHit(170, 1)
    expect(r.combo).toBe(2)
    expect(r.bonus).toBe('PERFECTO')
    expect(r.points).toBe(Math.round(1030 * 1.5) + 300)
  })
  it('errores penalizan y rompen el combo', () => {
    expect(scoreError('false')).toMatchObject({ combo: 0, points: -150 })
    expect(scoreError('miss').points).toBe(-100)
  })
  it('resumen y récord', () => {
    const rs = [scoreHit(250, 0), scoreError('false'), scoreHit(200, 0)]
    const s = summarize(rs)
    expect(s).toMatchObject({ hits: 2, errors: 1, avg: 225, best: 200, accuracy: 67 })
    expect(isBetter('classic', s, { avg: 300, score: 0 })).toBe(true)
    expect(isBetter('speed', s, { avg: 300, score: 1e9 })).toBe(false)
  })
  it('puntuación por acierto respeta el límite de la base de datos (≤ 5100)', () => {
    expect(scoreHit(80, 100).points).toBeLessThanOrEqual(5100)
  })
  it('plan diario determinista y distinto cada día', () => {
    const a = dailyPlan('2026-12-10')
    expect(a).toEqual(dailyPlan('2026-12-10'))
    expect(a).toHaveLength(8)
    expect(a).not.toEqual(dailyPlan('2026-12-11'))
    a.forEach((r) => {
      expect(r.fx).toBeGreaterThanOrEqual(0)
      expect(r.fx).toBeLessThan(1)
      expect(r.delay).toBeGreaterThan(0)
    })
  })
})
