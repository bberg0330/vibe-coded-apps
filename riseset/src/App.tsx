import { useEffect, useState } from 'react'
import { Wordmark } from './components/Wordmark'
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

type Stage = 'loading' | 'error' | 'quiz' | 'results' | 'next'

/** Routes between sign-in, the quiz and the results until the main tabs land. */
export default function App() {
  useMode()
  const session = useSession()
  const [stage, setStage] = useState<Stage>('loading')
  const [answers, setAnswers] = useState<QuizAnswers | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const userId = session?.user?.id
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setStage('loading')
    setAnswers(null)
    setError(null)
    if (!userId) return
    let cancelled = false
    api<{ onboarded: boolean }>('me')
      .then((me) => !cancelled && setStage(me.onboarded ? 'next' : 'quiz'))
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
      await api('me', { method: 'PUT', body: toProfile(a, deviceTimeZone() ?? 'UTC') })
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
  if (stage === 'results' && answers) return <YourSkin answers={answers} onBuildWeek={() => setStage('next')} onRetake={() => { setError(null); setStage('quiz') }} />
  return (
    <main className="screen">
      <div className="stack">
        <Wordmark />
        <h1 className="large-title">Next: your shelf</h1>
        <p className="callout secondary">Adding products and your first week arrive in the next update.</p>
      </div>
    </main>
  )
}
