import { bha, item, recoveryNight, retinal, testWeek } from '../test/week'
import { articleForItem, markRead, pickedArticle, readArticles, routineLine, sectionArticles, articleById } from './learn'

const ids = (s: ReturnType<typeof sectionArticles>) => Object.fromEntries(s.map((x) => [x.id, x.articles.map((a) => a.id)]))
const quiet = () => testWeek({ morning: [], nights: testWeek().nights.map((n) => recoveryNight(n.date)), shelfHasNightActives: false })

describe('learn', () => {
  it('picks the article for the week’s main night active', () => {
    expect(pickedArticle(testWeek()).id).toBe('recovery-nights')
    const acids = testWeek({ nights: testWeek().nights.map((n, i) => (i === 2 ? { ...n, kind: 'active', active: bha, steps: [bha] } : recoveryNight(n.date))) })
    expect(pickedArticle(acids).id).toBe('acids')
    expect(pickedArticle(quiet()).id).toBe('basics')
    expect(pickedArticle(null).id).toBe('basics')
  })

  it('lists the actives in this week’s plan, or all of them when there are none', () => {
    const w = testWeek()
    expect(ids(sectionArticles(w, pickedArticle(w)))).toEqual({
      basics: ['basics', 'how-much', 'sunscreen'],
      actives: ['retinoids', 'vitamin-c'],
      myths: ['niacinamide-vitamin-c', 'overdoing'],
    })
    const q = quiet()
    expect(ids(sectionArticles(q, pickedArticle(q)))).toEqual({
      basics: ['how-much', 'sunscreen'],
      actives: ['retinoids', 'vitamin-c', 'acids', 'recovery-nights'],
      myths: ['niacinamide-vitamin-c', 'overdoing'],
    })
  })

  it('links a step’s Why sheet to its article', () => {
    expect(articleForItem(retinal)?.id).toBe('retinoids')
    expect(articleForItem(bha)?.id).toBe('acids')
    expect(articleForItem(item('v', 'treat', 'vitamin_c'))?.id).toBe('vitamin-c')
    expect(articleForItem(item('s', 'protect'))?.id).toBe('sunscreen')
    expect(articleForItem(item('m', 'moisturise'))).toBeNull()
  })

  it('names the nights in this week’s plan that use the article’s active', () => {
    expect(routineLine(articleById('recovery-nights')!, testWeek())).toBe('Tue and Fri are retinoid nights, each followed by recovery')
    expect(routineLine(articleById('acids')!, testWeek())).toBeNull()
    expect(routineLine(articleById('basics')!, testWeek())).toBeNull()
    const one = testWeek({ nights: testWeek().nights.map((n, i) => (i === 1 ? n : recoveryNight(n.date))) })
    expect(routineLine(articleById('retinoids')!, one)).toBe('Tue is your retinoid night, followed by recovery')
  })

  it('remembers read articles on this device, and copes without storage', () => {
    localStorage.clear()
    markRead('sunscreen')
    expect([...readArticles()]).toEqual(['sunscreen'])
    localStorage.setItem('riseset.learn.read', 'not json')
    expect(readArticles().size).toBe(0)
  })
})
