import { Button } from '../components/Button'
import { NamedNotes } from '../components/NamedNotes'
import type { Card } from '../engine/cards'
import type { Drill } from '../engine/drill'
import { notesToReview, resultWords } from './drillWords'

type Props = {
  drill: Drill
  deck: readonly Card[]
  hasUnsaved: boolean
  onDone: () => void
  onPlayAgain: () => void
}

/** How a drill went, with the notes to look at again. CSS class: .notes-card */
export function DrillResult({ drill, deck, hasUnsaved, onDone, onPlayAgain }: Props) {
  return (
    <main className="screen">
      <div className="notes-card notes-card--alone">
        <h1 className="notes-card__title">You read all {drill.cards.length} notes</h1>
        <p className="notes-card__text">{resultWords(drill, hasUnsaved)}</p>
        <NamedNotes pitches={notesToReview(drill, deck)} />
        <div className="notes-card__actions">
          <Button onClick={onDone}>Done</Button>
          <Button variant="secondary" onClick={onPlayAgain}>
            Play it again
          </Button>
        </div>
      </div>
    </main>
  )
}
