import { describe, it, expect, beforeEach } from 'vitest'
import { loadExpanded, saveExpanded } from './seenBeforeView'

beforeEach(() => sessionStorage.clear())

describe('expanded Seen before years', () => {
  it('round-trips years, including the unknown-year group', () => {
    saveExpanded(new Set([1999, null]))
    expect(loadExpanded()).toEqual(new Set([1999, null]))
  })

  it('starts empty when nothing or something unreadable is saved', () => {
    expect(loadExpanded()).toEqual(new Set())
    sessionStorage.setItem('mn.seenBefore.expanded', '{not json')
    expect(loadExpanded()).toEqual(new Set())
    sessionStorage.setItem('mn.seenBefore.expanded', '["1999", 2001]')
    expect(loadExpanded()).toEqual(new Set([2001]))
  })
})
