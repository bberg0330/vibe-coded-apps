import '@testing-library/jest-dom/vitest'

// jsdom has no screen to ask about. A test that needs a phone replaces this.
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), { matches: false, media: query }) as MediaQueryList
