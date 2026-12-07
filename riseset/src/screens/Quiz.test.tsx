import { fireEvent, render, screen } from '@testing-library/react'
import { Quiz } from './Quiz'

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

describe('Quiz', () => {
  it('walks through all five questions and returns the answers', () => {
    const onDone = vi.fn()
    render(<Quiz onDone={onDone} />)
    expect(screen.getByText('Question 1 of 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Breakouts' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Visible pores' }))
    next()
    expect(screen.getByRole('heading', { name: 'How does your skin feel by midday?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Shiny only on my T-zone' }))
    next()
    fireEvent.click(screen.getByRole('radio', { name: 'Sometimes' }))
    next()
    fireEvent.click(screen.getByRole('radio', { name: 'Prefer not to say' }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'See my results' }))
    expect(onDone).toHaveBeenCalledWith({
      concerns: ['breakouts', 'pores'], skinType: 'combination', reactivity: 'sometimes', pregnancy: 'prefer_not',
      morningReminder: 450, eveningReminder: 1290,
    })
  })

  it('stops at three concerns', () => {
    render(<Quiz onDone={vi.fn()} />)
    for (const name of ['Breakouts', 'Redness', 'Dryness']) fireEvent.click(screen.getByRole('checkbox', { name }))
    expect(screen.getByRole('checkbox', { name: 'Fine lines' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Redness' })).toHaveAttribute('aria-checked', 'true')
  })

  it('goes back without losing answers', () => {
    render(<Quiz onDone={vi.fn()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dryness' }))
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('checkbox', { name: 'Dryness' })).toHaveAttribute('aria-checked', 'true')
  })
})
