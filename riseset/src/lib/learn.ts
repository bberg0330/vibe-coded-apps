import { ARTICLES, type Article, type ArticleId, type Section } from '../content/learn'
import { plannedActive, type ActiveClass, type ShelfItem } from '../engine/week'
import type { Week } from './today'
import { shortDay } from './week'

export const SECTIONS: { id: Section; title: string }[] = [
  { id: 'basics', title: 'The basics' },
  { id: 'actives', title: 'Actives on your shelf' },
  { id: 'myths', title: 'Mixing and myths' },
]

export const articleById = (id: ArticleId): Article => ARTICLES.find((a) => a.id === id)!

/** An id from outside the type system (e.g. storage), checked. */
export const isArticleId = (id: string): id is ArticleId => ARTICLES.some((a) => a.id === id)


/** "Picked for your week": the article for the week's main night active, else the basics. */
export function pickedArticle(week: Week | null): Article {
  const night = new Set(week?.nights.flatMap((n) => (n.active?.activeClass ? [n.active.activeClass] : [])) ?? [])
  if (night.has('retinoid')) return articleById('recovery-nights')
  if (night.has('bha') || night.has('aha')) return articleById('acids')
  return articleById('basics')
}

/**
 * The lists under the picked card. "Actives on your shelf" keeps the articles for
 * the actives the user owns (in use), or all of them when they own none.
 */
export function sectionArticles(owned: ReadonlySet<ActiveClass>, picked: Article): { id: Section; title: string; articles: Article[] }[] {
  return SECTIONS.map((s) => {
    let list = ARTICLES.filter((a) => a.section === s.id && a.id !== picked.id)
    if (s.id === 'actives' && owned.size > 0) {
      const mine = list.filter((a) => a.actives?.some((c) => owned.has(c)))
      if (mine.length) list = mine
    }
    return { ...s, articles: list }
  }).filter((s) => s.articles.length > 0)
}

/** "Read more" from a step's Why sheet: the article for its active, or the sunscreen one. */
export function articleForItem(item: Pick<ShelfItem, 'activeClass' | 'step'>): Article | null {
  switch (plannedActive(item)) {
    case 'retinoid': return articleById('retinoids')
    case 'aha':
    case 'bha': return articleById('acids')
    case 'vitamin_c': return articleById('vitamin-c')
  }
  return item.step === 'protect' ? articleById('sunscreen') : null
}

/** "Tue and Sat", "Mon, Wed and Fri" */
const listDays = (days: string[]) => (days.length < 2 ? days.join('') : `${days.slice(0, -1).join(', ')} and ${days.at(-1)}`)

/** "In your routine": when this week's plan uses the article's active (nights named), or null. */
export function routineLine(article: Article, week: Week | null): string | null {
  if (!week || !article.actives) return null
  const morning = week.morning.find((i) => i.activeClass && article.actives!.includes(i.activeClass))
  if (morning) return `${morning.name} is in your morning routine, every day`
  const nights = week.nights.filter((n) => n.active?.activeClass && article.actives!.includes(n.active.activeClass))
  if (!nights.length) return null
  const noun = nights.every((n) => n.active!.activeClass === 'retinoid') ? 'retinoid' : 'active'
  const days = listDays(nights.map((n) => shortDay(n.date)))
  return nights.length === 1
    ? `${days} is your ${noun} night, followed by recovery`
    : `${days} are ${noun} nights, each followed by recovery`
}

const READ_KEY = 'riseset.learn.read'

/** Articles opened on this device (a convenience: empty if storage is unavailable). */
/** The active classes on the shelf, in use. */
export const ownedActives = (shelf: { activeClass: ActiveClass | null; inUse: boolean }[]): Set<ActiveClass> =>
  new Set(shelf.flatMap((i) => (i.inUse && i.activeClass ? [i.activeClass] : [])))

export function readArticles(): Set<ArticleId> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(READ_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is ArticleId => typeof x === 'string' && isArticleId(x)) : [])
  } catch {
    return new Set()
  }
}

export function markRead(id: ArticleId) {
  try {
    const read = readArticles()
    read.add(id)
    localStorage.setItem(READ_KEY, JSON.stringify([...read]))
  } catch {
    // Storage blocked: the tick just won't show.
  }
}
