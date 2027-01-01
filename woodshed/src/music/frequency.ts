/** The MIDI number of a frequency, with cents after the point: 64.5 is halfway between E and F. */
export function frequencyToMidi(hertz: number): number {
  return 69 + 12 * Math.log2(hertz / 440)
}

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}
