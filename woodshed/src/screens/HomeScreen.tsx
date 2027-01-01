import { Button } from '../components/Button'

/** Where the app opens. Lessons join the two instruments here in a later step. CSS classes: .top-bar and .credit */
export function HomeScreen({ onPlayPiano, onTune }: { onPlayPiano: () => void; onTune: () => void }) {
  return (
    <main className="screen">
      <header className="top-bar">
        <h1 className="wordmark">Woodshed</h1>
        <div className="top-bar__actions">
          <Button variant="secondary" onClick={onPlayPiano}>
            <span className="wide-only">Play the piano</span>
            <span className="phone-only">Piano</span>
          </Button>
          <Button variant="secondary" onClick={onTune}>
            Tune <span className="wide-only">your guitar</span>
          </Button>
        </div>
      </header>
      {/* The recordings' licence asks for this, wherever they can be heard. */}
      <p className="credit">
        Piano sound: <a href="https://archive.org/details/SalamanderGrandPianoV3">Salamander Grand Piano</a>{' '}
        by Alexander Holm, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
    </main>
  )
}
