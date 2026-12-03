import { useEffect, useMemo, useState } from 'react'
import { routineAt, themeAt, type Routine, type Theme, type ThemePreference } from './mode'
import { deviceTimeZone, placeFromTimeZone } from './place'

/**
 * The current theme (follows the sun) and routine (follows the reminders),
 * rechecked once a minute. Keeps <html data-mode> and the browser theme
 * colour in step with the theme. `preference` comes from Settings once that
 * screen exists; until then it follows the sun.
 */
export function useMode(preference: ThemePreference = 'sun'): { theme: Theme; routine: Routine } {
  const place = useMemo(() => placeFromTimeZone(deviceTimeZone()), [])
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  const theme = themeAt(now, place, preference)
  const routine = routineAt(now)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.mode = theme
    const bg = getComputedStyle(root).getPropertyValue('--bg-base').trim()
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  }, [theme])
  return { theme, routine }
}
