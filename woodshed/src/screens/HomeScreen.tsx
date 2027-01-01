import { Button } from '../components/Button'

/** Where the app opens. Lessons join the tuner here in a later step. CSS class: .top-bar */
export function HomeScreen({ onTune }: { onTune: () => void }) {
  return (
    <main className="screen">
      <header className="top-bar">
        <h1 className="wordmark">Woodshed</h1>
        <Button variant="secondary" onClick={onTune}>
          Tune <span className="wide-only">your guitar</span>
        </Button>
      </header>
    </main>
  )
}
