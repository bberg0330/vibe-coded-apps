import type { Feeling } from './today'

/** Tight or red skin: the answers that give the plan recovery nights. */
export const isIrritated = (feeling: Feeling) => feeling === 'tight' || feeling === 'red'
