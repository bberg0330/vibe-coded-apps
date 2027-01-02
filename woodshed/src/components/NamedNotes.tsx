import { spokenList, type Pitch, pitchName } from '../music/pitch'
import { Staff } from './Staff'

/** A few notes on the treble staff with their names, to look at rather than play. */
export function NamedNotes({
  pitches,
  onLoadFailed,
}: {
  pitches: readonly Pitch[]
  onLoadFailed?: () => void
}) {
  const notes = pitches.map((pitch) => ({ pitch, label: pitchName(pitch) }))
  return (
    <Staff
      score={{ staff: 'treble', measures: [notes] }}
      label={`${spokenList(pitches)} on the treble staff`}
      onLoadFailed={onLoadFailed}
    />
  )
}
