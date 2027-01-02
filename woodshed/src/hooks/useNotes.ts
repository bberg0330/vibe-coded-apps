import { useEffect, useRef } from 'react'
import type { NoteEvent, NoteSource } from '../input/noteSource'

/** Calls the newest `onNote` for every note from a source, if there is one. */
export function useNotes(source: Pick<NoteSource, 'onNote'> | null, onNote: (note: NoteEvent) => void) {
  const newest = useRef(onNote)
  useEffect(() => {
    newest.current = onNote
  })
  useEffect(() => source?.onNote((note) => newest.current(note)), [source])
}
