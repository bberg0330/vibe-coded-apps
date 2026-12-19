import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ScoresSheet } from './ScoresSheet'
import { popcornmeterMark, tomatometerMark } from './ScoreRows'
import { ScoresCard } from './ScoresCard'
import { resetScoresForTests } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'

const heat = { tmdbId: 1, title: 'Heat', year: 1995 }

beforeEach(() => { resetScoresForTests(); resetRtRequestsForTests() })
afterEach(() => vi.unstubAllGlobals())

/** The rows as [name, source, value] triples, in order. */
function rows() {
  return screen.getAllByRole('listitem').map((li) => [
    li.querySelector('.score-name')?.textContent,
    li.querySelector('.score-source')?.textContent,
    li.querySelector('.score-value')?.textContent,
  ])
}

describe('ScoresSheet', () => {
  it('lists every source on its own scale under the film and year', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79), critic: 67, audience: 74 } })
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Heat · 1995' })).toBeInTheDocument()
    expect(rows()).toEqual([
      ['Tomatometer', 'Rotten Tomatoes · % of critics', '93%'],
      ['Popcornmeter', 'Rotten Tomatoes · % of audience', '79%'],
      ['IMDb', 'Everyone · out of 10', '7.4'],
      ['Metacritic', 'Critics · out of 100', '67'],
    ])
    expect(screen.getByText(/refreshed nightly/)).toBeInTheDocument()
  })

  it('shows — for a missing score and keeps logos decorative', () => {
    resetScoresForTests({ '1': { rt: rt(93, null), critic: null, audience: null } })
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    expect(rows().map((r) => r[2])).toEqual(['93%', '—No score', '—No score', '—No score'])
    for (const img of screen.getByRole('dialog').querySelectorAll('img')) expect(img).toHaveAttribute('alt', '')
  })

  it('looks up IMDb and Metacritic when they are not cached yet', async () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ 1: { critic: 67, audience: 81 } }) })
    vi.stubGlobal('fetch', f)
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    expect(await screen.findByText('8.1')).toBeInTheDocument()
    expect(String(f.mock.calls[0][0])).toContain('/api/omdb?ids=1')
  })

  it('closes from Done and from the scrim', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79), critic: 67, audience: 74 } })
    const onClose = vi.fn()
    render(<ScoresSheet film={heat} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close scores' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('Score label', () => {
  it('names the one label the film earns above the rows, with a sentence naming every score', () => {
    resetScoresForTests({ '1': { rt: rt(96, 62), critic: 88, audience: 68 } })
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    const label = screen.getByText('Critics’ darling')
    expect(label.tagName).toBe('P') // a label, not a control
    expect(screen.getByText('Critics rate it higher than audiences: 96% and 88 from critics, 62% and 6.8 from audiences.')).toBeInTheDocument()
    expect(label.compareDocumentPosition(screen.getByRole('list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('waits for IMDb and Metacritic before labelling, so the label never flips', async () => {
    // Rotten Tomatoes alone would say Critics' darling; with IMDb and Metacritic it's Divisive.
    resetScoresForTests({ '1': { rt: rt(96, 62) } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ 1: { critic: 50, audience: 85 } }) }))
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    expect(screen.queryByText('Critics’ darling')).not.toBeInTheDocument()
    expect(await screen.findByText('Divisive')).toBeInTheDocument()
    expect(screen.queryByText('Critics’ darling')).not.toBeInTheDocument()
  })

  it('shows no label and no sentence when the scores agree', () => {
    resetScoresForTests({ '1': { rt: rt(84, 81), critic: 75, audience: 76 } })
    const { container } = render(<ScoresSheet film={heat} onClose={() => {}} />)
    expect(container.ownerDocument.querySelector('.score-label')).toBeNull()
    expect(container.ownerDocument.querySelector('.score-sentence')).toBeNull()
  })

  it('appears on the Cast screen’s Scores card too', () => {
    resetScoresForTests({ '1': { rt: rt(41, 92), critic: 38, audience: 79 } })
    render(<ScoresCard tmdbId={1} />)
    const section = screen.getByRole('region', { name: 'Scores' })
    expect(within(section).getByText('Crowd pleaser')).toBeInTheDocument()
    expect(within(section).getByText(/^Audiences rate it higher than critics: 92% and 7.9/)).toBeInTheDocument()
  })
})

describe('Rotten Tomatoes marks', () => {
  it('follow RT’s own flags: Certified Fresh and Verified Hot lead, at 36pt', () => {
    const top = rt(97, 94, { certifiedFresh: true, verifiedHot: true })
    expect(tomatometerMark(top)).toMatchObject({ name: 'certified-fresh', height: 36 })
    expect(popcornmeterMark(top)).toMatchObject({ name: 'verified-hot', height: 36 })
  })

  it('go by RT’s sentiment over the number', () => {
    const mixed = rt(62, 61, { criticsSentiment: 'NEGATIVE', audienceSentiment: 'NEGATIVE' })
    expect(tomatometerMark(mixed)).toMatchObject({ name: 'rotten', height: 28 })
    expect(popcornmeterMark(mixed)).toMatchObject({ name: 'spilled', height: 28 })
    const fresh = rt(58, 59, { criticsSentiment: 'POSITIVE', audienceSentiment: 'POSITIVE' })
    expect(tomatometerMark(fresh).name).toBe('fresh')
    expect(popcornmeterMark(fresh).name).toBe('positive')
  })

  it('fall back to RT’s 60% line when the page gives no sentiment', () => {
    const none = { criticsSentiment: null, audienceSentiment: null }
    expect(tomatometerMark(rt(59, 60, none)).name).toBe('rotten')
    expect(popcornmeterMark(rt(59, 60, none)).name).toBe('positive')
  })

  it('size the other logos so the RT pair leads', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79), critic: 67, audience: 74 } })
    render(<ScoresSheet film={heat} onClose={() => {}} />)
    const height = (name: string) => screen.getByRole('dialog').querySelector(`img[data-logo="${name}"]`)?.getAttribute('height')
    expect([height('imdb'), height('metacritic')]).toEqual(['18', '26'])
  })
})

describe('ScoresCard', () => {
  it('shows every score under a Scores heading', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79), critic: 67, audience: 74 } })
    render(<ScoresCard tmdbId={1} />)
    const section = screen.getByRole('region', { name: 'Scores' })
    expect(within(section).getAllByRole('listitem')).toHaveLength(4)
  })

  it('is hidden when the film has no Rotten Tomatoes score', () => {
    resetScoresForTests({ '1': { rt: null, critic: 67, audience: 74 } })
    const { container } = render(<ScoresCard tmdbId={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})
