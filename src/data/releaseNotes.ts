import type { IconName } from '../components/icons'

/** One line in the What's new sheet: a glyph or icon, a title and one sentence. */
export type ReleaseRow = {
  title: string
  body: string
} & (
  /** One of the app's line icons... */
  | { icon: IconName; glyph?: never }
  /** ...or a single character like ✓. */
  | { glyph: string; icon?: never }
)

/** One release's notes. Written by hand, in the Movie Night voice (docs/VOICE.md), at most four rows. */
export interface ReleaseNote {
  /** Identifies the release; the "seen" marker stores this. */
  id: string
  /** ISO date (yyyy-mm-dd) the release went out. */
  date: string
  title: string
  subtitle: string
  rows: ReleaseRow[]
}

/**
 * Newest first. Adding an entry here is what makes the sheet appear once for
 * everyone; ship a fix with no entry and nobody is nagged.
 */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    id: '2027-01-02-similar-films',
    date: '2027-01-02',
    title: 'Now showing: the supporting cast',
    subtitle: 'A fuller row of recommendations',
    rows: [
      { glyph: '🎬', title: 'More to pick from', body: 'When a film’s cast doesn’t give us enough, “Because you watched” adds similar films too.' },
    ],
  },
  {
    id: '2027-01-02-longer-row',
    date: '2027-01-02',
    title: 'Now showing: the extended cut',
    subtitle: 'More recommendations, less waiting',
    rows: [
      { glyph: '🍿', title: 'A longer, quicker row', body: '“Because you watched” now has up to 20 films and shows up sooner. Swipe along to see them all.' },
    ],
  },
  {
    id: '2026-12-21-why-this-one',
    date: '2026-12-21',
    title: 'Now showing: the reason why',
    subtitle: 'Recommendations say why they’re on the list',
    rows: [
      { glyph: '💬', title: 'Why this one', body: 'Each recommendation now says why it’s there: a film you loved with the same actor, or the cast it shares with the last one you watched.' },
    ],
  },
  {
    id: '2026-12-21-watch-again',
    date: '2026-12-21',
    title: 'Now showing: encore',
    subtitle: 'Films you both loved, ready for a second night',
    rows: [
      { glyph: '🔁', title: 'Watch again', body: 'Films you both loved over a year ago, if they’re on your services. Find the button beside Swipe together.' },
    ],
  },
  {
    id: '2026-12-21-your-taste',
    date: '2026-12-21',
    title: 'Now showing: your taste',
    subtitle: 'What the two of you watch most',
    rows: [
      { glyph: '🎭', title: 'Your taste', body: 'Your Year now lists the genres you watched most, and the one you liked best. It shows up once Movie Night knows the genres.' },
    ],
  },
  {
    id: '2026-12-21-whats-new',
    date: '2026-12-21',
    title: 'Now showing: four new tricks',
    subtitle: 'Swipe, share, remember and a heads-up when films leave',
    rows: [
      { glyph: '🃏', title: 'Swipe together', body: 'Each of you says yes or no to up to ten films from the Watchlist, passing one phone. Films you both liked are tonight’s shortlist.' },
      { glyph: '🔗', title: 'Share this film', body: 'Open any film and tap Share this film to send it through your phone’s share sheet. The link opens that film in Movie Night.' },
      { glyph: '📍', title: 'Picks up where you left off', body: 'Movie Night reopens on your last tab, and Pick for us keeps tonight’s length until you log the film. Tap Any to clear it.' },
      { glyph: '🚪', title: 'Just left', body: 'When a Watchlist film leaves every one of your services, the bell says so, so you can catch up on it elsewhere or let it go.' },
    ],
  },
  {
    id: '2026-12-21-offline',
    date: '2026-12-21',
    title: 'Now showing: no bars required',
    subtitle: 'Your lists open even without signal',
    rows: [
      { icon: 'offline', title: 'Works on bad signal', body: 'No connection? Movie Night opens anyway and shows your watchlist and history as of your last visit. Saving waits until you’re back online.' },
    ],
  },
  {
    id: '2026-12-20-rewind-rotten-tomatoes',
    date: '2026-12-20',
    title: 'Now showing: Rewind, by the tomatoes',
    subtitle: 'Every list now follows the scores on the rows',
    rows: [
      { icon: 'rewind', title: 'Ranked by Rotten Tomatoes', body: 'Rewind years now rank by the Tomatometer and Popcornmeter you see on each row. Films without a Rotten Tomatoes score sit out until they get one.' },
    ],
  },
  {
    id: '2026-12-19-rewind-scores',
    date: '2026-12-19',
    title: 'Now showing: Rewind, re-ranked',
    subtitle: 'Every year’s top 100 weighs all four scores',
    rows: [
      { icon: 'rewind', title: 'Fresh lists', body: 'Rewind years now rank by Rotten Tomatoes, IMDb and Metacritic. Each year updates over the next few nights.' },
    ],
  },
  {
    id: '2026-12-19-every-score',
    date: '2026-12-19',
    title: 'Now showing: every score counts',
    subtitle: 'Rotten Tomatoes, IMDb and Metacritic, weighed together',
    rows: [
      { glyph: '✓', title: 'Better picks', body: 'Recommendations weigh all four scores now. Scroll Search for tonight’s picks.' },
      { glyph: '›', title: 'Smarter sorts', body: 'Sort your watchlist by Critic or Audience score to see them blended.' },
    ],
  },
  {
    id: '2026-12-19-score-labels',
    date: '2026-12-19',
    title: 'Now showing: critics vs. the crowd',
    subtitle: 'The scores now say when critics and audiences disagree',
    rows: [
      { glyph: '›', title: 'Darling, pleaser or divisive', body: 'Open a film’s scores to see if critics or audiences loved it more, or couldn’t agree.' },
    ],
  },
  {
    id: '2026-12-19-scores-sheet',
    date: '2026-12-19',
    title: 'Now showing: every score',
    subtitle: 'One tap from a card to the whole scorecard',
    rows: [
      { glyph: '›', title: 'The full scorecard', body: 'Tap the scores on any card for Rotten Tomatoes, IMDb and Metacritic side by side.' },
    ],
  },
  {
    id: '2026-12-19-tomato-scores',
    date: '2026-12-19',
    title: 'Back to the tomatoes',
    subtitle: 'The critics and the crowd, straight from Rotten Tomatoes',
    rows: [
      { glyph: '🍅', title: 'Tomatometer and Popcornmeter', body: 'Every card now shows what the critics and the crowd think on Rotten Tomatoes. A film they haven\'t scored yet just goes without.' },
    ],
  },
  {
    id: '2026-12-18-plex-everywhere',
    date: '2026-12-18',
    title: 'Plex, wherever you look',
    subtitle: 'Spot Plex films anywhere you browse',
    rows: [
      { glyph: '↗', title: 'Plex badges everywhere', body: 'Search, cast lists, recommendations and Pick for us now show Plex ↗ on films you can watch from a shared library.' },
    ],
  },
  {
    id: '2026-12-18',
    date: '2026-12-18',
    title: 'Free seats in the house',
    subtitle: 'A friend’s Plex library, on the big screen',
    rows: [
      { glyph: '↗', title: 'Plex', body: 'Connect Plex in Settings and films from libraries shared with you get a Plex badge. Tap it to watch, no rental needed.' },
    ],
  },
  {
    id: '2026-12-09',
    date: '2026-12-09',
    title: 'Missed one?',
    subtitle: 'One more way to answer the roll call',
    rows: [
      { glyph: '🍿', title: 'Didn’t watch', body: 'Missed a movie night? Mark it “Didn’t watch” anywhere you rate.' },
    ],
  },
  {
    id: '2026-12-08',
    date: '2026-12-08',
    title: 'Fresh reels this week',
    subtitle: 'Four new tricks for movie night',
    rows: [
      { glyph: '★', title: 'Rate it after', body: 'Thumbs up, down or loved it, and we’ll remember whose pick it was.' },
      { glyph: '↻', title: 'Whose turn?', body: 'We keep score of picks, so nobody hogs the remote.' },
      { glyph: '🎲', title: 'Pick for us', body: 'Can’t decide? Set a runtime and we’ll choose from what’s on your services.' },
      { icon: 'rewind', title: 'Your year', body: 'Rewind now recaps your year: films, hours, streaks and your favourites.' },
    ],
  },
  {
    id: '2026-11-25',
    date: '2026-11-25',
    title: 'Now showing: what’s new',
    subtitle: 'Four upgrades, fresh off the projector',
    rows: [
      { glyph: '✓', title: 'One-tap Tonight', body: 'Tap ✓ and it’s tonight’s feature. Changed your mind? Move it to Seen before.' },
      { glyph: '＋', title: 'Log a film', body: 'Seen something that’s on no list? Add it from History.' },
      { icon: 'bell', title: 'Alerts', body: 'Ding! A film on your watchlist just became watchable.' },
      { glyph: '‹', title: 'Getting around', body: 'Back says where it’s going. Any tab takes you home in one tap.' },
    ],
  },
]

export function latestRelease(notes: ReleaseNote[] = RELEASE_NOTES): ReleaseNote | null {
  return notes[0] ?? null
}

/** How many unseen releases the catch-up sheet shows in full; the rest wait in Settings. */
export const CATCH_UP_MAX = 3

/**
 * The releases newer than the one this profile last saw, newest first. A profile that has never
 * seen one, or whose marker is no longer in the list (a new device, cleared storage), gets only
 * the latest so it isn't buried in history. Up to date gives none.
 */
export function unseenReleases(seenId: string | null, notes: ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
  if (notes.length === 0) return []
  const at = seenId === null ? -1 : notes.findIndex((n) => n.id === seenId)
  return at === -1 ? [notes[0]] : notes.slice(0, at)
}

/** A release's short name for a list: its title without the "Now showing: " lead-in. */
export function releaseLabel(title: string): string {
  return title.replace(/^Now showing:\s*/i, '')
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-11-25" -> "25 Nov". Falls back to the input if it isn't an ISO date. */
export function formatReleaseDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ''}`.trim()
}

const seenKey = (profileId: string) => `mn.whatsNewSeen.${profileId}`

/** The release id this profile last saw on this device, or null. Never throws (private mode, blocked storage). */
export function getSeenRelease(profileId: string): string | null {
  try { return localStorage.getItem(seenKey(profileId)) } catch { return null }
}

/** Remembers the release as seen on this device for this profile. A storage failure just means it may show again. */
export function markReleaseSeen(profileId: string, releaseId: string): void {
  try { localStorage.setItem(seenKey(profileId), releaseId) } catch { /* shown again next time at worst */ }
}
