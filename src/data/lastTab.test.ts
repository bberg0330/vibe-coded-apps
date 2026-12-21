import { beforeEach, describe, expect, it } from 'vitest'
import { isBareHash, rememberedTab, rememberTab } from './lastTab'

describe('last tab', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to Search', () => {
    expect(rememberedTab()).toBe('search')
  })

  it('remembers each tab', () => {
    for (const tab of ['watchlist', 'history', 'rewind'] as const) {
      rememberTab(tab)
      expect(rememberedTab()).toBe(tab)
    }
  })

  it('forgets when Search is chosen', () => {
    rememberTab('history')
    rememberTab('search')
    expect(localStorage.getItem('mn.lastTab')).toBeNull()
    expect(rememberedTab()).toBe('search')
  })

  it('ignores unexpected stored values', () => {
    localStorage.setItem('mn.lastTab', 'settings')
    expect(rememberedTab()).toBe('search')
  })

  it('treats only an empty address as bare', () => {
    expect(isBareHash('')).toBe(true)
    expect(isBareHash('#')).toBe(true)
    expect(isBareHash('#/')).toBe(true)
    expect(isBareHash('#/watchlist')).toBe(false)
    expect(isBareHash('#/movie/heat-1995-949')).toBe(false)
  })
})
