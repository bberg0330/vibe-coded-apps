import type { Answer } from '../engine/schedule'
import type { ProgressStore } from './progressStore'

/** Keeps answers only until the page closes, for tests. */
export function createMemoryProgressStore(saved: readonly Answer[] = []): ProgressStore {
  const answers = new Map(saved.map((answer) => [answer.id, answer]))
  return {
    loadAnswers: async () => [...answers.values()],
    saveAnswer: async (answer) => void answers.set(answer.id, answer),
  }
}
