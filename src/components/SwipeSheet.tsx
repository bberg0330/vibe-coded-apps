import { useEffect, useState } from 'react'
import { posterUrl } from '../api/tmdb'
import { Button } from './Button'
import { PlexBadge } from './PlexBadge'
import { RtScores } from './RtScores'
import { SectionHeading } from './SectionHeading'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { formatRuntime } from '../data/pickForUs'
import { MIN_DECK, matchesOf } from '../data/swipeTogether'
import type { Profile } from '../data/profiles'
import type { PlexFilm, WatchlistEntry } from '../types'

const TITLE = 'Swipe together'

type Props = {
  /** The films to swipe, best score first; null while the where-to-watch lookups are still answering. */
  deck: WatchlistEntry[] | null
  /** Who swipes, in order. One phone is passed between them. */
  profiles: Profile[]
  /** Films in a Plex library shared with the household: the card gets a "Plex ↗" link. */
  plex?: ReadonlyMap<number, PlexFilm>
  onWatch: (entry: WatchlistEntry) => void
  /** No match: hand over to Pick for us. */
  onPickForUs: () => void
  onClose: () => void
}

const meta = (e: WatchlistEntry) => [e.movie.year, e.runtimeMin ? formatRuntime(e.runtimeMin) : null].filter(Boolean).join(' · ')

function Poster({ entry, className }: { entry: WatchlistEntry; className: string }) {
  return entry.movie.posterPath
    ? <img className={className} src={posterUrl(entry.movie.posterPath, 'w342') ?? undefined} alt="" />
    : <div className={`${className} poster-empty`} aria-hidden="true" />
}

/** One film, big: the swipe card, and the lone match. */
function FilmCard({ entry, plex }: { entry: WatchlistEntry; plex?: PlexFilm }) {
  return (
    <div className="swipe-card" aria-live="polite">
      <Poster entry={entry} className="pick-poster swipe-poster" />
      <h3 className="pick-title">{entry.movie.title}</h3>
      <p className="pick-meta">{meta(entry)}</p>
      <div className="swipe-scores"><RtScores movie={entry.movie} /></div>
      {plex && <div className="badges pick-plex"><PlexBadge title={entry.movie.title} plex={plex} /></div>}
    </div>
  )
}

/**
 * Swipe together: each profile in turn says yes or no to the deck, passing one phone
 * between them ("Pass to Brian"). Films everyone liked are the matches: a list to choose
 * from, the one film, or "No double feature tonight" with a way into Pick for us. Swipes live in
 * this component only; closing the sheet forgets them. ✓ / ✗ are plain buttons, no gestures.
 * Figma: Movie Night UX/UI Baseline · 03 Screens · 28. .sheet.pick-sheet
 */
export function SwipeSheet({ deck, profiles, plex, onWatch, onPickForUs, onClose }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose)
  // The deck is frozen once it arrives, so a late runtime or score doesn't reshuffle it mid-swipe.
  const [frozen, setFrozen] = useState<WatchlistEntry[] | null>(null)
  if (frozen === null && deck !== null) setFrozen(deck)
  const [turn, setTurn] = useState(0)
  const [card, setCard] = useState(0)
  const [handoff, setHandoff] = useState(false)
  const [likes, setLikes] = useState<number[][]>(() => profiles.map(() => []))

  const films = frozen ?? []
  const done = frozen !== null && frozen.length >= MIN_DECK && turn >= profiles.length
  const step = frozen === null ? 'checking' : frozen.length < MIN_DECK ? 'small' : done ? 'result' : handoff ? 'handoff' : 'swipe'
  // Moves the screen reader and keyboard to the new step when the swipe buttons go away.
  useEffect(() => { if (step === 'handoff' || step === 'result') dialogRef.current?.focus() }, [step, dialogRef])

  const answer = (liked: boolean) => {
    const entry = films[card]
    if (liked) setLikes((all) => all.map((l, i) => (i === turn ? [...l, entry.movie.tmdbId] : l)))
    if (card + 1 < films.length) { setCard(card + 1); return }
    setCard(0)
    setTurn(turn + 1)
    setHandoff(turn + 1 < profiles.length)
  }

  const matches = step === 'result' ? matchesOf(films, likes.map((l) => new Set(l))) : []
  const heading = step === 'result' ? (matches.length === 1 ? 'It’s a match' : matches.length > 1 ? 'Tonight’s matches' : TITLE) : TITLE
  const closeBtn = <Button variant="secondary" onClick={onClose}>Close</Button>

  let body
  if (step === 'checking') {
    body = <div className="pick-empty" aria-live="polite"><p>Checking what’s streaming…</p></div>
  } else if (step === 'small') {
    body = (
      <div className="pick-empty">
        <p>Your services have too short a lineup to swipe. Save a few more to the Watchlist.</p>
        {closeBtn}
      </div>
    )
  } else if (step === 'handoff') {
    const next = profiles[turn]
    body = (
      <div className="swipe-handoff">
        <h3 className="pick-title">Pass to {next.name}</h3>
        <p className="pick-meta">{profiles[turn - 1].name}’s done. Hand the phone over, no peeking.</p>
        <Button onClick={() => setHandoff(false)}>{next.name}’s turn</Button>
      </div>
    )
  } else if (step === 'swipe') {
    const entry = films[card]
    body = (
      <>
        <p className="pick-source">{profiles[turn].name} · {card + 1} of {films.length}</p>
        <FilmCard entry={entry} plex={plex?.get(entry.movie.tmdbId)} />
        <div className="pick-actions">
          <Button variant="secondary" onClick={() => answer(false)}><span aria-hidden="true">✗ </span>Not tonight<span className="sr-only">, skip {entry.movie.title}</span></Button>
          <Button onClick={() => answer(true)}><span aria-hidden="true">✓ </span>Watch it<span className="sr-only">, {entry.movie.title}</span></Button>
        </div>
      </>
    )
  } else if (matches.length === 0) {
    body = (
      <div className="swipe-handoff">
        <h3 className="pick-title">No double feature tonight</h3>
        <p className="pick-meta">Nothing made both your lists. Want us to pick one?</p>
        <div className="pick-actions">
          <Button onClick={onPickForUs}><span aria-hidden="true">🎲 </span>Pick for us</Button>
          {closeBtn}
        </div>
      </div>
    )
  } else if (matches.length === 1) {
    const entry = matches[0]
    body = (
      <>
        <p className="pick-source">You both said yes.</p>
        <FilmCard entry={entry} plex={plex?.get(entry.movie.tmdbId)} />
        <div className="pick-actions">
          <Button onClick={() => onWatch(entry)}>✓ Watch tonight</Button>
          {closeBtn}
        </div>
      </>
    )
  } else {
    body = (
      <>
        <p className="pick-source">You both liked {matches.length} films. Pick one.</p>
        <ul className="match-list">
          {matches.map((entry) => (
            <li key={entry.movie.tmdbId} className="match-row">
              <Poster entry={entry} className="match-poster" />
              <div className="match-text">
                <span className="match-title">{entry.movie.title}</span>
                <span className="pick-meta">{entry.movie.year}</span>
              </div>
              <Button onClick={() => onWatch(entry)}>✓ Watch tonight<span className="sr-only">, {entry.movie.title}</span></Button>
            </li>
          ))}
        </ul>
      </>
    )
  }

  return (
    <>
      <button className="scrim" aria-label={`Close ${TITLE}`} tabIndex={-1} onClick={onClose} />
      <div className="sheet mark-sheet pick-sheet" role="dialog" tabIndex={-1} ref={dialogRef} aria-modal="true" aria-label={TITLE}>
        <div className="topbar">
          <SectionHeading>{heading}</SectionHeading>
          <button className="link tap-target" onClick={onClose}>Close</button>
        </div>
        {body}
      </div>
    </>
  )
}
