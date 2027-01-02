import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { resetRecommendationCache } from './data/recommendationCache'
import { resetRememberedListsForTests } from './data/rememberedLists'
import { resetGenreCache } from './data/genreCache'

afterEach(() => {
  resetRecommendationCache()
  resetRememberedListsForTests()
  resetGenreCache()
  // No DOM in the server project.
  if (typeof localStorage !== 'undefined') localStorage.clear()
})
