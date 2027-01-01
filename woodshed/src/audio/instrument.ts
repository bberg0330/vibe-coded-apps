/** Something that plays notes. The piano and the guitar are the same code with different recordings. */
export type Instrument = {
  /** Gets the notes from `low` to `high` ready to play. Rejects if any can't be; call it again to retry those. */
  load: (low: number, high: number) => Promise<void>
  /** Plays a note right now. Null, and silence, if it isn't ready. */
  play: (midi: number) => Sound | null
}

/** A note that is playing. */
export type Sound = {
  /** When it ends by itself, on the context's clock. */
  end: number
  /** Lets it fade, as a piano does when the key comes up. */
  stop: () => void
}
