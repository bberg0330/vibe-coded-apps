import { useId } from 'react'
import type { SheetState } from '../lib/shelf'
import { Button, TextButton } from './Button'
import { Sheet } from './Sheet'

const COPY: Record<SheetState, string> = {
  'in-use': 'Finished it, or taking a break? Retiring takes it out of your routine. You can bring it back any time.',
  'not-scheduled': 'It’s on your shelf but not in your week.',
  'left-out': 'It’s on your shelf but not in your week.',
  'no-room': 'Your two active nights already go to a retinoid and a BHA. Retire one of them to make room.',
  retired: 'It’s out of your week. Bring it back to use it again.',
}

type Props = {
  name: string
  brand: string | null
  /** When it is scheduled, as its row says. */
  schedule: string
  state: SheetState
  saving: boolean
  failed: boolean
  onSchedule: () => void
  onRetire: () => void
  onBringBack: () => void
  onClose: () => void
}

/** Retire, schedule or bring back one product (Figma "Product sheet — …"). */
export function ProductSheet({ name, brand, schedule, state, saving, failed, onSchedule, onRetire, onBringBack, onClose }: Props) {
  const title = useId()
  return (
    <Sheet labelledBy={title} className="product-sheet" onClose={() => { if (!saving) onClose() }}>
      <h2 id={title} className="title-2">{name}</h2>
      <p className="subheadline secondary">{[brand, schedule].filter(Boolean).join(' · ')}</p>
      <p className="subheadline product-sheet__body">{COPY[state]}</p>
      {failed && !saving && <p role="alert" className="save-error">Couldn’t save that. Nothing has changed, so try again.</p>}
      {state === 'not-scheduled' && <Button disabled={saving} onClick={onSchedule}>Schedule it</Button>}
      {state === 'retired'
        ? <Button disabled={saving} onClick={onBringBack}>Bring it back</Button>
        : <Button variant="secondary" disabled={saving} onClick={onRetire}>Retire it</Button>}
      <TextButton disabled={saving} onClick={onClose}>Close</TextButton>
    </Sheet>
  )
}
