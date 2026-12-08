import { ARTICLES, type Article, type Section } from '../content/learn'
import type { ActiveClass, ShelfItem } from '../engine/week'
import type { Week } from './today'
import { shortDay } from './week'

export const SECTIONS: { id: Section; title: string }[] = [
  { id: 'basics', title: 'The basics' },
  { id: 'actives', title: 'Actives on your shelf' },
  { id: 'myths', title: 'Mixing and myths' },
]

export const articleById = (id: string) => ARTICLES.find((a) => a.id === id) ?? null

/** Every active class in this week's plan, morning and night. */
function plannedActives(week: Week | null): Set<ActiveClass> {
  const items = week ? [...week.morning, ...week.nights.flatMap((n) => n.steps)] : []
  return new Set(items.flatMap((i) => (i.activeClass ? [i.activeClass] : [])))
}

/** "Picked for your week": the article for the week's main night active, else the basics. */
export function pickedArticle(week: Week | null): Article {
  const night = new Set(week?.nights.flatMap((n) => (n.active?.activeClass ? [n.active.activeClass] : [])) ?? [])
  if (night.has('retinoid')) return articleById('recovery-nights')!
  if (night.has('bha') || night.has('aha')) return articleById('acids')!
  return articleById('basics')!
}

/**
 * The lists under the picked card. "Actives on your shelf" keeps the articles for
 * actives in this week's plan, or all of them when there are none.
 */
export function sectionArticles(week: Week | null, picked: Article): { id: Section; title: string; articles: Article[] }[] {
  const owned = plannedActives(week)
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
export function articleForItem(item: ShelfItem): Article | null {
  switch (item.activeClass) {
    case 'retinoid': return articleById('retinoids')
    case 'aha':
    case 'bha': return articleById('acids')
    case 'vitamin_c': return articleById('vitamin-c')
  }
  return item.step === 'protect' ? articleById('sunscreen') : null
}

/** "Tue and Sat", "Mon, Wed and Fri" */
const listDays = (days: string[]) => (days.length < 2 ? days.join('') : `${days.slice(0, -1).join(', ')} and ${days.at(-1)}`)

/** "In your routine": the nights this week that use the article's active, or null when none do. */
export function routineLine(article: Article, week: Week | null): string | null {
  if (!week || !article.actives) return null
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
export function readArticles(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(READ_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function markRead(id: string) {
  try {
    const read = readArticles()
    read.add(id)
    localStorage.setItem(READ_KEY, JSON.stringify([...read]))
  } catch {
    // Storage blocked: the tick just won't show.
  }
}
