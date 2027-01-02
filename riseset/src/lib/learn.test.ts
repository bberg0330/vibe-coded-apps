import { bha, item, recoveryNight, retinal, testWeek } from '../test/week'
import { articleById, articleForItem, markRead, ownedActives, pickedArticle, readArticles, routineLine, sectionArticles } from './learn'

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

  it('lists the actives on the shelf, or all of them when there are none', () => {
    const w = testWeek()
    const shelf = [{ activeClass: 'retinoid' as const, inUse: true }, { activeClass: 'vitamin_c' as const, inUse: true }, { activeClass: 'bha' as const, inUse: false }, { activeClass: null, inUse: true }]
    expect([...ownedActives(shelf)]).toEqual(['retinoid', 'vitamin_c'])
    expect(ids(sectionArticles(ownedActives(shelf), pickedArticle(w)))).toEqual({
      basics: ['basics', 'how-much', 'sunscreen'],
      actives: ['retinoids', 'vitamin-c'],
      myths: ['niacinamide-vitamin-c', 'overdoing'],
    })
    const q = quiet()
    expect(ids(sectionArticles(new Set(), pickedArticle(q)))).toEqual({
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
    expect(articleForItem(item('cs', 'protect', 'vitamin_c'))?.id).toBe('sunscreen')
    expect(articleForItem(item('m', 'moisturise'))).toBeNull()
  })

  it('names the nights in this week’s plan that use the article’s active', () => {
    expect(routineLine(articleById('recovery-nights')!, testWeek())).toBe('Tue and Fri are retinoid nights, each followed by recovery')
    expect(routineLine(articleById('acids')!, testWeek())).toBeNull()
    expect(routineLine(articleById('vitamin-c'), testWeek())).toBe('Vitamin C 10% is in your morning routine, every day')
    expect(routineLine(articleById('basics')!, testWeek())).toBeNull()
    const one = testWeek({ nights: testWeek().nights.map((n, i) => (i === 1 ? n : recoveryNight(n.date))) })
    expect(routineLine(articleById('retinoids')!, one)).toBe('Tue is your retinoid night, followed by recovery')
  })

  it('remembers read articles on this device, and copes without storage', () => {
    localStorage.clear()
    markRead('sunscreen')
    expect([...readArticles()]).toEqual(['sunscreen'])
    localStorage.setItem('riseset.learn.read', JSON.stringify(['sunscreen', 'gone', 3]))
    expect([...readArticles()]).toEqual(['sunscreen'])
    localStorage.setItem('riseset.learn.read', 'not json')
    expect(readArticles().size).toBe(0)
  })
})
