import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RtScores } from './RtScores'
import { ScoresSheetHost } from './ScoresSheet'
import { resetScoresForTests, rememberScores } from '../data/scores'
import { resetRtRequestsForTests } from '../api/rt'
import { rt } from '../data/rtScores.testutil'

const film = (tmdbId: number) => ({ tmdbId, title: 'Heat', year: 1995 })

beforeEach(() => { resetScoresForTests(); resetRtRequestsForTests() })
afterEach(() => vi.unstubAllGlobals())

describe('RtScores', () => {
  it('shows the Tomatometer with 🍅 and the Popcornmeter with 🍿', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    render(<RtScores movie={film(1)} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 93%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 79%')
  })

  it('gives each score a spoken name and hides the emoji from screen readers', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    render(<RtScores movie={film(1)} />)
    const tomato = screen.getByTitle('Tomatometer')
    expect(tomato.querySelector('[aria-hidden="true"]')).toHaveTextContent('🍅')
    expect(tomato.querySelector('.sr-only')).toHaveTextContent('Tomatometer')
  })

  it('hides a missing score rather than showing a placeholder', () => {
    resetScoresForTests({ '1': { rt: rt(93, null) } })
    render(<RtScores movie={film(1)} />)
    expect(screen.getByTitle('Tomatometer')).toBeInTheDocument()
    expect(screen.queryByTitle('Popcornmeter')).not.toBeInTheDocument()
  })

  it('shows nothing when the film has no Rotten Tomatoes score, even with Metacritic and IMDb scores', () => {
    resetScoresForTests({ '1': { critic: 80, audience: 75 }, '2': { rt: rt(null, null) } })
    const { container, rerender } = render(<RtScores movie={film(1)} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RtScores movie={film(2)} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RtScores movie={film(3)} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the scores after an OMDb lookup is remembered for the same film', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    rememberScores(1, { critic: 80, audience: 75 })
    render(<RtScores movie={film(1)} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('93%')
  })

  it('asks the server about a film the startup load had no answer for, and shows the scores when they come', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ 7: rt(88, 93) }) })
    vi.stubGlobal('fetch', f)
    render(<RtScores movie={film(7)} />)
    expect(await screen.findByTitle('Tomatometer')).toHaveTextContent('🍅 88%')
    expect(String(f.mock.calls[0][0])).toContain('/api/rt?ids=7')
  })

  it('does not ask about a film already answered, even with "no score"', () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    resetScoresForTests({ '1': { rt: null } })
    render(<RtScores movie={film(1)} />)
    expect(f).not.toHaveBeenCalled()
  })

  it('is plain text outside a Scores sheet host', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    render(<RtScores movie={film(1)} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('opens the Scores sheet from a button ending in a muted ›, without the tap reaching the card', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79), critic: 67, audience: 74 } })
    const onCard = vi.fn()
    render(<ScoresSheetHost><div onClick={onCard}><RtScores movie={film(1)} /></div></ScoresSheetHost>)
    const button = screen.getByRole('button', { name: /93%\s*Tomatometer.*79%\s*Popcornmeter.*all scores for Heat/ })
    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    expect(button.querySelector('.scores-cue')).toHaveTextContent('›')
    fireEvent.click(button)
    expect(onCard).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Scores for Heat' })).toBeInTheDocument()
  })

  it('is not a button when the film has no Rotten Tomatoes score, so there is no sheet to open', () => {
    resetScoresForTests({ '1': { rt: null, critic: 67, audience: 74 } })
    const { container } = render(<ScoresSheetHost><RtScores movie={film(1)} /></ScoresSheetHost>)
    expect(container).toBeEmptyDOMElement()
  })
})
