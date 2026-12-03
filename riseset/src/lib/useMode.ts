import { useEffect, useState } from 'react'
import { modeAt, type Mode } from './mode'

/** Keeps <html data-mode> and the browser theme colour in step with the clock, checking once a minute. */
export function useMode(): Mode {
  const [mode, setMode] = useState<Mode>(() => modeAt(new Date()))
  useEffect(() => {
    const id = setInterval(() => setMode(modeAt(new Date())), 60_000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    const root = document.documentElement
    root.dataset.mode = mode
    const bg = getComputedStyle(root).getPropertyValue('--bg-base').trim()
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  }, [mode])
  return mode
}
