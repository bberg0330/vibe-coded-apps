import { useEffect, useState } from 'react'
import { routineAt, themeAt, type Mode, type ThemePreference } from './mode'
import { deviceTimeZone, placeFromTimeZone } from './place'

/**
 * The current theme (follows the sun) and routine (follows the reminders),
 * rechecked once a minute. Keeps <html data-mode> and the browser theme
 * colour in step with the theme.
 */
export function useMode(preference: ThemePreference = 'sun'): { theme: Mode; routine: Mode } {
  const read = () => {
    const now = new Date()
    return { theme: themeAt(now, placeFromTimeZone(deviceTimeZone(), now), preference), routine: routineAt(now) }
  }
  const [mode, setMode] = useState(read)
  useEffect(() => {
    setMode(read())
    const id = setInterval(() => setMode(read()), 60_000)
    return () => clearInterval(id)
  }, [preference])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.mode = mode.theme
    const bg = getComputedStyle(root).getPropertyValue('--bg-base').trim()
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  }, [mode.theme])
  return mode
}
