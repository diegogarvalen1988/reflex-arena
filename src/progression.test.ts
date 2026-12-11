import { describe, expect, it } from 'vitest'
import { nextTier, tierFor, ACHIEVEMENTS } from './progression'
import { scoreHit, summarize } from './engine'

describe('progression', () => {
  it('categorías por promedio', () => {
    expect(tierFor(null)).toBeNull()
    expect(tierFor(200)?.name).toBe('Diamond')
    expect(tierFor(250)?.name).toBe('Platinum')
    expect(tierFor(300)?.name).toBe('Gold')
    expect(tierFor(350)?.name).toBe('Silver')
    expect(tierFor(500)?.name).toBe('Bronze')
  })
  it('siguiente categoría y distancia', () => {
    const n = nextTier(330)!
    expect(n.tier.name).toBe('Gold')
    expect(n.gap).toBe(21)
    expect(n.progress).toBeGreaterThan(0)
    expect(nextTier(150)).toBeNull()
  })
  it('logros se evalúan con la partida', () => {
    const results = [190, 210, 240, 170, 175].map((ms, i) => scoreHit(ms, i))
    const ctx = { mode: 'classic' as const, s: summarize(results), results, newRecord: false, wonChallenge: false }
    const got = ACHIEVEMENTS.filter((a) => a.test(ctx)).map((a) => a.id)
    expect(got).toEqual(expect.arrayContaining(['first', 'sub250', 'sub200', 'gold', 'diamond', 'accuracy', 'combo5']))
    expect(got).not.toContain('speedster')
  })
})
