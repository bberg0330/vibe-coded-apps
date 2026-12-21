import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { resetRecommendationCache } from './data/recommendationCache'
import { resetGenreCache } from './data/genreCache'

afterEach(() => {
  resetRecommendationCache()
  resetGenreCache()
  // No DOM in the server project.
  if (typeof localStorage !== 'undefined') localStorage.clear()
})
