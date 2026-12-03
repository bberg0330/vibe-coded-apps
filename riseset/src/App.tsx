import { useEffect, useState } from 'react'
import { modeAt, type Mode } from './lib/mode'

/** Half sun on a horizon (Figma "Logo Mark"). Colours follow the current mode. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 27a16 16 0 0 1 32 0Z" fill="var(--active)" />
      <rect x="2" y="27" width="44" height="3" rx="1.5" fill="var(--label-primary)" />
    </svg>
  )
}

/** Keeps <html data-mode> in step with the clock, checking once a minute. */
export function useMode(now: () => Date = () => new Date()): Mode {
  const [mode, setMode] = useState<Mode>(() => modeAt(now()))
  useEffect(() => {
    const id = setInterval(() => setMode(modeAt(now())), 60_000)
    return () => clearInterval(id)
  }, [now])
  useEffect(() => {
    document.documentElement.dataset.mode = mode
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'night' ? '#12142B' : '#F3F6F8')
  }, [mode])
  return mode
}

export default function App() {
  const mode = useMode()
  return (
    <main className="app">
      <div className="wordmark">
        <LogoMark />
        riseset
      </div>
      <h1 className="large-title">{mode === 'night' ? 'Good evening' : 'Good morning'}</h1>
      <p className="subheadline">Your skin, on a schedule. Your routine is coming soon.</p>
    </main>
  )
}
