import type { Answer } from '../engine/schedule'

/** Where the learner's answers are kept. Everything else about their progress is worked out from these. */
export type ProgressStore = {
  loadAnswers: () => Promise<Answer[]>
  /** Resolves once the answer is kept, and rejects if it can't be. Saving the same one again is harmless. */
  saveAnswer: (answer: Answer) => Promise<void>
}
