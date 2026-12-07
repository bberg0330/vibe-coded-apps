import { useEffect, useState } from 'react'
import { api, ApiError } from './lib/api'
import { supabase } from './lib/supabase'
import { Button } from './components/Button'
import { deviceTimeZone } from './lib/place'
import { toProfile, type QuizAnswers } from './lib/quiz'
import { useMode } from './lib/useMode'
import { useSession } from './lib/useSession'
import { Quiz } from './screens/Quiz'
import { SignIn } from './screens/SignIn'
import { YourSkin } from './screens/YourSkin'
import { Shelf } from './screens/Shelf'
import { AddProduct } from './screens/AddProduct'
import type { ShelfRow } from './lib/shelf'

type Stage = 'loading' | 'error' | 'quiz' | 'results' | 'shelf' | 'add'
type Me = { onboarded: boolean; profile: { pregnant: boolean }; shelf: ShelfRow[] }

/** Routes between sign-in, the quiz, the results and the Shelf until the main tabs land. */
export default function App() {
  useMode()
  const session = useSession()
  const [stage, setStage] = useState<Stage>('loading')
  const [answers, setAnswers] = useState<QuizAnswers | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shelf, setShelf] = useState<ShelfRow[]>([])
  const [pregnant, setPregnant] = useState(true)

  const userId = session?.user?.id
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setStage('loading')
    setAnswers(null)
    setError(null)
    if (!userId) return
    let cancelled = false
    api<Me>('me')
      .then((me) => {
        if (cancelled) return
        setShelf(Array.isArray(me?.shelf) ? me.shelf.filter((i) => i && typeof i.id === 'string') : [])
        setPregnant(me.profile?.pregnant ?? true)
        setStage(me.onboarded ? 'shelf' : 'quiz')
      })
      .catch((e: Error) => {
        if (cancelled) return
        // An expired session signs out; anything else is shown with a retry, never the quiz.
        if (e instanceof ApiError && e.status === 401) void supabase()?.auth.signOut()
        else { setError(e.message); setStage('error') }
      })
    return () => { cancelled = true }
  }, [userId, attempt])

  async function finishQuiz(a: QuizAnswers) {
    setSaving(true)
    try {
      const profile = toProfile(a, deviceTimeZone() ?? 'UTC')
      await api('me', { method: 'PUT', body: profile })
      setPregnant(profile.pregnant)
      setAnswers(a)
      setStage('results')
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (session === undefined) return <main className="screen" aria-busy="true" />
  if (session === null) return <SignIn />
  if (stage === 'loading') return <main className="screen" aria-busy="true" />
  if (stage === 'error') return (
    <main className="screen screen--centered">
      <div className="stack stack--center">
        <h1 className="title-2">We couldn’t load your routine</h1>
        <p className="callout secondary centered">{error}</p>
      </div>
      <div className="footer"><Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button></div>
    </main>
  )
  if (stage === 'quiz') return (
    <>
      {error && <p role="alert" className="banner-error">{error}</p>}
      <Quiz onDone={finishQuiz} saving={saving} initial={answers ?? undefined} />
    </>
  )
  if (stage === 'results' && answers) return <YourSkin answers={answers} onBuildWeek={() => setStage('shelf')} onRetake={() => { setError(null); setStage('quiz') }} />
  if (stage === 'add') return (
    <AddProduct
      shelf={shelf}
      pregnant={pregnant}
      onAdded={(item) => setShelf((items) => [...items, item])}
      onClose={() => setStage('shelf')}
    />
  )
  return <Shelf shelf={shelf} pregnant={pregnant} onAdd={() => setStage('add')} />
}
