import { ARTICLES } from './learn'

const text = (a: (typeof ARTICLES)[number]) =>
  [a.title, a.summary, ...a.body.map((b) => ('p' in b ? b.p : 'myth' in b ? `${b.myth} ${b.fact}` : b.caution))].join(' ')

describe('Learn articles', () => {
  it('has unique ids and a reading time for each', () => {
    expect(new Set(ARTICLES.map((a) => a.id)).size).toBe(ARTICLES.length)
    for (const a of ARTICLES) expect(a.minutes).toBeGreaterThan(0)
  })

  it('makes cosmetic claims only, and claims no review', () => {
    for (const a of ARTICLES) {
      expect(text(a)).not.toMatch(/\b(cures?|treats?|heals?|treatment for|clinically proven|guaranteed?)\b|reviewed by/i)
    }
  })

  it('cautions about pregnancy wherever retinoids are the subject', () => {
    for (const a of ARTICLES.filter((x) => x.actives?.length === 1 && x.actives[0] === 'retinoid')) {
      expect(a.body.some((b) => 'caution' in b && /pregnan/i.test(b.caution))).toBe(true)
    }
  })
})
