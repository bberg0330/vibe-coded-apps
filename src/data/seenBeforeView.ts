/** Which Seen before years are expanded (a release year, or null for films with no year). */
/** Session-scoped, like the scroll position, so Back reopens the same years before scrolling back into them. */
const EXPANDED_KEY = 'mn.seenBefore.expanded'

export function loadExpanded(): Set<number | null> {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(EXPANDED_KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((y): y is number | null => y === null || typeof y === 'number') : [])
  } catch {
    return new Set()
  }
}

export function saveExpanded(years: Set<number | null>): void {
  try {
    sessionStorage.setItem(EXPANDED_KEY, JSON.stringify([...years]))
  } catch {
    // Storage full or blocked: years just start collapsed again.
  }
}
