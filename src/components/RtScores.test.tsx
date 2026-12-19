import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RtScores } from './RtScores'
import { resetScoresForTests, rememberScores } from '../data/scores'
import { rt } from '../data/rtScores.testutil'

beforeEach(() => { resetScoresForTests() })

describe('RtScores', () => {
  it('shows the Tomatometer with 🍅 and the Popcornmeter with 🍿', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    render(<RtScores tmdbId={1} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('🍅 93%')
    expect(screen.getByTitle('Popcornmeter')).toHaveTextContent('🍿 79%')
  })

  it('gives each score a spoken name and hides the emoji from screen readers', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    render(<RtScores tmdbId={1} />)
    const tomato = screen.getByTitle('Tomatometer')
    expect(tomato.querySelector('[aria-hidden="true"]')).toHaveTextContent('🍅')
    expect(tomato.querySelector('.sr-only')).toHaveTextContent('Tomatometer')
  })

  it('hides a missing score rather than showing a placeholder', () => {
    resetScoresForTests({ '1': { rt: rt(93, null) } })
    render(<RtScores tmdbId={1} />)
    expect(screen.getByTitle('Tomatometer')).toBeInTheDocument()
    expect(screen.queryByTitle('Popcornmeter')).not.toBeInTheDocument()
  })

  it('shows nothing when the film has no Rotten Tomatoes score, even with Metacritic and IMDb scores', () => {
    resetScoresForTests({ '1': { critic: 80, audience: 75 }, '2': { rt: rt(null, null) } })
    const { container, rerender } = render(<RtScores tmdbId={1} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RtScores tmdbId={2} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<RtScores tmdbId={3} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('keeps the scores after an OMDb lookup is remembered for the same film', () => {
    resetScoresForTests({ '1': { rt: rt(93, 79) } })
    rememberScores(1, { critic: 80, audience: 75 })
    render(<RtScores tmdbId={1} />)
    expect(screen.getByTitle('Tomatometer')).toHaveTextContent('93%')
  })
})
