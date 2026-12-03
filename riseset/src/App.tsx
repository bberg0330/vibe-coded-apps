import { Wordmark } from './components/Wordmark'
import { useMode } from './lib/useMode'

/** Placeholder home until the onboarding and Today screens land. */
export default function App() {
  const { routine } = useMode()
  return (
    <main className="app">
      <Wordmark />
      <h1 className="large-title">{routine === 'night' ? 'Good evening' : 'Good morning'}</h1>
      <p className="subheadline">Your skin, on a schedule. Your routine is coming soon.</p>
    </main>
  )
}
