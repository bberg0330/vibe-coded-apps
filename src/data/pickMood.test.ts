import { describe, it, expect, beforeEach } from 'vitest'
import { MOOD_MAX_AGE_MS, rememberLength, rememberedLength } from './pickMood'

beforeEach(() => localStorage.clear())
const NOW = 1_800_000_000_000

describe('pick length memory', () => {
  it('opens on Any when nothing was chosen', () => {
    expect(rememberedLength(10, NOW)).toBe('any')
  })

  it('remembers tonight’s choice', () => {
    rememberLength('under90', 10, NOW)
    expect(rememberedLength(10, NOW + 60_000)).toBe('under90')
  })

  it('lapses after twelve hours', () => {
    rememberLength('under2h', 10, NOW)
    expect(rememberedLength(10, NOW + MOOD_MAX_AGE_MS - 1)).toBe('under2h')
    expect(rememberedLength(10, NOW + MOOD_MAX_AGE_MS)).toBe('any')
  })

  it('lapses once another movie night is logged', () => {
    rememberLength('under90', 10, NOW)
    expect(rememberedLength(11, NOW + 1000)).toBe('any')
  })

  it('choosing Any forgets it', () => {
    rememberLength('under90', 10, NOW)
    rememberLength('any', 10, NOW)
    expect(rememberedLength(10, NOW)).toBe('any')
  })

  it('reads damaged or odd stored data as Any', () => {
    for (const bad of ['{nope', '5', 'null', JSON.stringify({ filter: 'nonsense', at: NOW, watches: 10 }), JSON.stringify({ filter: 'under90', at: 'x', watches: 10 }), JSON.stringify({ filter: 'under90', at: NOW + 1e9, watches: 10 })]) {
      localStorage.setItem('mn.pickLength', bad)
      expect(rememberedLength(10, NOW)).toBe('any')
    }
  })
})
