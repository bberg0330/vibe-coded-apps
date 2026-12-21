// The tab the household last used on this device, so the app reopens where they left off.
import type { Tab } from '../components/TabBar'

const KEY = 'mn.lastTab'
const TABS: readonly Tab[] = ['search', 'rewind', 'watchlist', 'history']

/** The tab to open on a launch with no link: the last one used here, or Search. Stored data is untrusted. */
export function rememberedTab(): Tab {
  try {
    const raw = localStorage.getItem(KEY)
    return TABS.find((t) => t === raw) ?? 'search'
  } catch {
    return 'search'
  }
}

/** Remembers the tab in use. Search is the default, so it just forgets. */
export function rememberTab(tab: Tab): void {
  try {
    if (tab === 'search') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, tab)
  } catch { /* storage unavailable: the tab just doesn't last */ }
}

/** True when the address names no screen of its own (an empty or bare "#/" hash), so a remembered tab may open. */
export function isBareHash(hash: string): boolean {
  return hash.replace(/^#\/?/, '') === ''
}
