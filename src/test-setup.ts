import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { resetRecommendationCache } from './data/recommendationCache'

afterEach(() => {
  resetRecommendationCache()
  // No DOM in the server project.
  if (typeof localStorage !== 'undefined') localStorage.clear()
})
