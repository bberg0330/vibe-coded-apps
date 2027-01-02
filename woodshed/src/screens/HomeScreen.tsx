import { useState } from 'react'
import { Button } from '../components/Button'
import { NamedNotes } from '../components/NamedNotes'
import type { Card } from '../engine/cards'
import { spokenList } from '../music/pitch'

type Props = {
  /** The notes to practice, until there are lessons to choose from. */
  deck: readonly Card[]
  onPractice: () => void
  onPlayPiano: () => void
  onTune: () => void
}

/** Where the app opens. CSS classes: .top-bar, .notes-card and .credit */
export function HomeScreen({ deck, onPractice, onPlayPiano, onTune }: Props) {
  const [hasMusic, setHasMusic] = useState(true)
  const pitches = deck.map(({ pitch }) => pitch)
  return (
    <main className="screen">
      <header className="top-bar">
        <h1 className="wordmark">Woodshed</h1>
        <div className="top-bar__actions">
          <Button variant="secondary" onClick={onPlayPiano}>
            <span className="wide-only">Play the piano</span>
            <span className="phone-only">Piano</span>
          </Button>
          <Button variant="secondary" onClick={onTune}>
            Tune <span className="wide-only">your guitar</span>
          </Button>
        </div>
      </header>
      <div className="notes-card">
        <h2 className="notes-card__title">Your first three notes</h2>
        <p className="notes-card__text">
          Eight notes to read and play, all on the thinnest string. No timer.
        </p>
        {/* Only a picture here, so it is left out if it can't load. The drill says what to do about it. */}
        {hasMusic && <NamedNotes pitches={pitches} onLoadFailed={() => setHasMusic(false)} />}
        <div className="notes-card__actions">
          <Button onClick={onPractice}>Practice {spokenList(pitches)}</Button>
        </div>
      </div>
      {/* The recordings' licence asks for this, wherever they can be heard. */}
      <p className="credit">
        Piano sound: <a href="https://archive.org/details/SalamanderGrandPianoV3">Salamander Grand Piano</a>{' '}
        by Alexander Holm, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
    </main>
  )
}
