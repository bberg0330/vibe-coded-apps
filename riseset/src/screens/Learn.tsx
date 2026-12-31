import { useEffect, useRef } from 'react'
import { SendFeedback } from '../components/SendFeedback'
import { Button } from '../components/Button'
import type { Article as ArticleData, ArticleId } from '../content/learn'
import type { ActiveClass } from '../engine/week'
import { pickedArticle, routineLine, sectionArticles } from '../lib/learn'
import type { Week } from '../lib/today'

const minutes = (a: ArticleData) => `${a.minutes} min read`

/**
 * Learn (Figma "Learn — Home"): an article picked for this week's plan, then the
 * basics, the actives on the shelf (all of them if none) and myths.
 */
export function Learn({ week, owned, read, onOpen }: {
  week: Week | null
  owned: ReadonlySet<ActiveClass>
  read: ReadonlySet<ArticleId>
  onOpen: (id: ArticleId) => void
}) {
  const picked = pickedArticle(week)
  return (
    <main className="screen learn">
      <header className="learn__header">
        <h1 className="large-title">Learn</h1>
        <p className="subheadline secondary">Short reads that explain your routine</p>
      </header>
      <section className="learn-pick" aria-labelledby="learn-pick-title">
        <p className="footnote learn-pick__eyebrow">Picked for your week</p>
        <h2 id="learn-pick-title" className="title-2">{picked.title}</h2>
        <p className="subheadline secondary">{picked.summary}</p>
        <p className="footnote secondary">{minutes(picked)}</p>
        <Button className="learn-pick__read" onClick={() => onOpen(picked.id)}>Read now</Button>
      </section>
      {sectionArticles(owned, picked).map((s) => (
        <section key={s.id} className="learn-section" aria-labelledby={`learn-${s.id}`}>
          <h2 id={`learn-${s.id}`} className="headline">{s.title}</h2>
          <ul className="learn-list">
            {s.articles.map((a) => (
              <li key={a.id}>
                <button type="button" className="learn-row" onClick={() => onOpen(a.id)}>
                  <span className="learn-row__text">
                    <span className="body">{a.title}</span>
                    <span className="footnote secondary">
                      {read.has(a.id) ? <>Read <span aria-hidden="true">✓</span></> : minutes(a)}
                    </span>
                  </span>
                  <span className="learn-row__chevron" aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <SendFeedback screen="learn" />
    </main>
  )
}

/**
 * One article (Figma "Learn — Article"), full screen over the tab it was opened
 * from. "In your routine" shows only when the article's active is in this week's plan.
 */
export function Article({ article, week, backLabel, onBack, onGoToWeek }: {
  article: ArticleData
  week: Week | null
  backLabel: string
  onBack: () => void
  onGoToWeek: () => void
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [article.id])
  // The page behind stays put while the article scrolls.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])
  const routine = routineLine(article, week)
  return (
    <main className="screen article">
      <nav className="article__nav" aria-label="Article">
        <button type="button" className="article__back" onClick={onBack}><span aria-hidden="true">‹ </span>{backLabel}</button>
      </nav>
      <p className="footnote secondary">{minutes(article)}</p>
      <h1 ref={title} tabIndex={-1} className="large-title">{article.title}</h1>
      {article.body.map((b, i) =>
        'p' in b ? <p key={i} className="body">{b.p}</p>
        : 'myth' in b ? (
          <aside key={i} className="article__myth">
            <h2 className="headline">{b.myth}</h2>
            <p className="subheadline">{b.fact}</p>
          </aside>
        ) : <p key={i} className="sheet__caution footnote">{b.caution}</p>,
      )}
      {routine && (
        <button type="button" className="article__routine" onClick={onGoToWeek}>
          <span className="article__routine-text">
            <span className="footnote secondary">In your routine</span>
            <span className="body">{routine}</span>
          </span>
          <span className="learn-row__chevron" aria-hidden="true">›</span>
        </button>
      )}
    </main>
  )
}
