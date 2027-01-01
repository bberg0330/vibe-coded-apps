import { useEffect, useMemo, useRef, useState } from 'react'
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
import { isoDay } from './lib/days'
import { planContext, type ShelfRow } from './lib/shelf'
import type { Week } from './lib/today'
import { Today } from './screens/Today'
import { WeekCheckinSheet } from './components/WeekCheckin'
import type { CheckinKind } from './lib/feedback'
import { TabBar } from './components/TabBar'
import { Week as WeekScreen } from './screens/Week'
import { Article, Learn } from './screens/Learn'
import { articleById, markRead, ownedActives, readArticles } from './lib/learn'
import type { ArticleId } from './content/learn'
import type { Checkins } from './lib/checkins'

type Stage = 'loading' | 'error' | 'quiz' | 'results' | 'today' | 'week' | 'learn' | 'shelf' | 'add'
const isTab = (s: Stage): s is 'today' | 'week' | 'learn' => s === 'today' || s === 'week' || s === 'learn'

type Me = { onboarded: boolean; profile: { pregnant: boolean; skinType?: string | null }; shelf: ShelfRow[]; checkins?: Checkins | null }

const readCheckins = (me: Me): Checkins | null =>
  me.checkins && typeof me.checkins.startedOn === 'string' && Array.isArray(me.checkins.answered) ? me.checkins : null

/** Routes between sign-in, the quiz, the results and the four tabs (Today, Week, Learn and Shelf). */
export default function App() {
  useMode()
  const session = useSession()
  const [stage, setStage] = useState<Stage>('loading')
  const [answers, setAnswers] = useState<QuizAnswers | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shelf, setShelf] = useState<ShelfRow[]>([])
  const [pregnant, setPregnant] = useState(true)
  const [skinType, setSkinType] = useState<string | null>(null)
  const [checkins, setCheckins] = useState<Checkins | null>(null)
  const [openCheckin, setOpenCheckin] = useState<CheckinKind | null>(null)
  // An open Learn article sits over the tab it was opened from, which keeps its scroll position.
  const [articleId, setArticleId] = useState<ArticleId | null>(null)
  // Back returns focus to whatever opened the article, if it is still on screen.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (articleId === null && opener.current?.isConnected) opener.current.focus()
    if (articleId === null) opener.current = null
  }, [articleId])
  const [read, setRead] = useState(readArticles)

  const userId = session?.user?.id
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setStage('loading')
    setAnswers(null)
    setCheckins(null)
    setOpenCheckin(null)
    setError(null)
    if (!userId) return
    let cancelled = false
    api<Me>('me')
      .then((me) => {
        if (cancelled) return
        setShelf(Array.isArray(me?.shelf) ? me.shelf.filter((i) => i && typeof i.id === 'string') : [])
        setPregnant(me.profile?.pregnant ?? true)
        setSkinType(typeof me.profile?.skinType === 'string' ? me.profile.skinType : null)
        setCheckins(readCheckins(me))
        setStage(me.onboarded ? 'today' : 'quiz')
      })
      .catch((e: Error) => {
        if (cancelled) return
        // An expired session signs out; anything else is shown with a retry, never the quiz.
        if (e instanceof ApiError && e.status === 401) void supabase()?.auth.signOut()
        else { setError(e.message); setStage('error') }
      })
    return () => { cancelled = true }
  }, [userId, attempt])

  // Coming back to the app, or finishing the quiz, rereads the check-ins: one may be answered on
  // another device. A failed reread keeps what we have; the card is optional.
  const [checkinVersion, setCheckinVersion] = useState(0)
  useEffect(() => {
    if (!userId || checkinVersion === 0) return
    let cancelled = false
    api<Me>('me')
      .then((me) => {
        const next = readCheckins(me)
        // Keep answers saved here while this request was on its way.
        if (!cancelled && next) setCheckins((c) => ({ ...next, answered: [...new Set([...next.answered, ...(c?.answered ?? [])])] }))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [userId, checkinVersion])

  // The week's plan: loaded once the app is past the quiz and again after anything that changes it.
  // Shelf and Add product use its date, tonight's tick and any recovery pause.
  const [week, setWeek] = useState<Week | null>(null)
  // The device's date when it loaded: after midnight, or a failed reload, it no longer says what today is.
  const [weekLoadedOn, setWeekLoadedOn] = useState<string | null>(null)
  const [weekError, setWeekError] = useState<string | null>(null)
  const [weekVersion, setWeekVersion] = useState(0)
  // Add product returns to the tab it was opened from.
  const [addFrom, setAddFrom] = useState<'today' | 'shelf'>('shelf')
  // Coming back to the app (e.g. the next morning) reloads the plan.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState !== 'visible') return; setWeekVersion((n) => n + 1); setCheckinVersion((n) => n + 1) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])
  useEffect(() => {
    if (!isTab(stage) && stage !== 'shelf' && stage !== 'add') return
    let cancelled = false
    setWeekError(null)
    api<Week>('week')
      .then((w) => { if (!cancelled) { setWeek(w); setWeekLoadedOn(isoDay(new Date())) } })
      .catch((e: Error) => { if (!cancelled) setWeekError(e.message) })
    return () => { cancelled = true }
  }, [stage, weekVersion, shelf])
  const deviceDay = isoDay(new Date())
  const plan = useMemo(() => planContext(weekLoadedOn === deviceDay ? week : null, pregnant), [week, weekLoadedOn, deviceDay, pregnant])

  async function finishQuiz(a: QuizAnswers) {
    setSaving(true)
    try {
      const profile = toProfile(a, deviceTimeZone() ?? 'UTC')
      await api('me', { method: 'PUT', body: profile })
      setPregnant(profile.pregnant)
      setAnswers(a)
      setStage('results')
      setCheckinVersion((n) => n + 1)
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
      plan={plan}
      onAdded={setShelf}
      onClose={() => setStage(addFrom)}
    />
  )
  const tabs = <TabBar active={isTab(stage) ? stage : 'shelf'} onChange={(t) => { setArticleId(null); setStage(t) }} />
  const weekChanged = () => setWeekVersion((n) => n + 1)
  const openArticle = (id: ArticleId) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    markRead(id)
    setRead((r) => new Set(r).add(id))
    setArticleId(id)
  }
  const article = articleId ? articleById(articleId) : null
  const articleView = article && (
    <Article
      article={article}
      week={week}
      backLabel={stage === 'learn' ? 'Learn' : 'Back'}
      onBack={() => setArticleId(null)}
      onGoToWeek={() => { setArticleId(null); setStage('week') }}
    />
  )
  // While an article is open, the tab behind it (and the tab bar) is hidden from focus and screen readers.
  const behind = article ? { inert: '' } : {}
  // Keyed and last in every tab, so switching tabs mid-send keeps it.
  const checkinSheet = openCheckin && (
    <WeekCheckinSheet
      key={openCheckin}
      kind={openCheckin}
      onAnswered={() => setCheckins((c) => c && { ...c, answered: [...c.answered, openCheckin] })}
      onClose={() => setOpenCheckin(null)}
    />
  )
  if (stage === 'learn') return (
    <div className="tabbed">
      <div className="tabbed__page" {...behind}>
      <Learn week={week} owned={ownedActives(shelf)} read={read} onOpen={openArticle} />
      {tabs}
      </div>
      {articleView}
      {checkinSheet}
    </div>
  )
  if (stage === 'today' || stage === 'week') return (
    <div className="tabbed">
      <div className="tabbed__page" {...behind}>
      {week ? (
        stage === 'today'
          ? <Today key={week.today} week={week} checkins={checkins} onAnswerCheckin={setOpenCheckin} onWeekChanged={weekChanged} onAddProducts={() => { setAddFrom('today'); setStage('add') }} onOpenArticle={openArticle} />
          : <WeekScreen key={week.today} week={week} skinType={skinType} onWeekChanged={weekChanged} onGoToShelf={() => setStage('shelf')} onOpenArticle={openArticle} />
      ) : weekError ? (
        <main className="screen screen--centered">
          <div className="stack stack--center">
            <h1 className="title-2">{stage === 'today' ? 'We couldn’t load today’s routine' : 'We couldn’t load your week'}</h1>
            <p className="callout secondary centered">{weekError}</p>
          </div>
          <div className="footer"><Button onClick={() => setWeekVersion((n) => n + 1)}>Try again</Button></div>
        </main>
      ) : (
        <main className="screen" aria-busy="true" />
      )}
      {tabs}
      </div>
      {articleView}
      {checkinSheet}
    </div>
  )
  return (
    <div className="tabbed">
      <div className="tabbed__page">
        <Shelf shelf={shelf} plan={plan} onAdd={() => { setAddFrom('shelf'); setStage('add') }} />
        {tabs}
      </div>
      {checkinSheet}
    </div>
  )
}
