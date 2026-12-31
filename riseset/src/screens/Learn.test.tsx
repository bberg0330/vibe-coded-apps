import { fireEvent, render, screen, within } from '@testing-library/react'
import { articleById } from '../lib/learn'
import { recoveryNight, testWeek } from '../test/week'
import { Article, Learn } from './Learn'

describe('Learn', () => {
  it('picks an article for the week and lists the rest by section, with read ticks', () => {
    const onOpen = vi.fn()
    render(<Learn week={testWeek()} owned={new Set(['retinoid', 'vitamin_c'])} read={new Set(['how-much'])} onOpen={onOpen} />)
    expect(screen.getByRole('heading', { name: 'Why a recovery night follows every retinal night' })).toBeInTheDocument()
    const basics = screen.getByRole('region', { name: 'The basics' })
    expect(within(basics).getByRole('button', { name: /How much product is enough\?.*Read$/ })).toBeInTheDocument()
    expect(within(basics).getByRole('button', { name: /Sunscreen every morning.*2 min read/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Read now' }))
    expect(onOpen).toHaveBeenCalledWith('recovery-nights')
  })

  it('ends with a Send feedback row that opens the feedback sheet', () => {
    render(<Learn week={testWeek()} owned={new Set()} read={new Set()} onOpen={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Send feedback/ }))
    expect(screen.getByRole('dialog', { name: 'Send feedback' })).toBeInTheDocument()
  })

  it('shows every active when the week has none', () => {
    const quiet = testWeek({ morning: [], nights: testWeek().nights.map((n) => recoveryNight(n.date)) })
    render(<Learn week={quiet} owned={new Set()} read={new Set()} onOpen={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Cleanse, moisturise, protect: the three that matter' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Actives on your shelf' })).getAllByRole('button')).toHaveLength(4)
  })
})

describe('Article', () => {
  it('shows the article with its caution and the nights it applies to, and goes back', () => {
    const onBack = vi.fn()
    const onGoToWeek = vi.fn()
    render(<Article article={articleById('recovery-nights')!} week={testWeek()} backLabel="Learn" onBack={onBack} onGoToWeek={onGoToWeek} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Why a recovery night follows every retinal night' })).toHaveFocus()
    expect(screen.getByText('2 min read')).toBeInTheDocument()
    expect(screen.queryByText(/reviewed/i)).toBeNull()
    expect(screen.getByText(/Leave retinoids out/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tue and Fri are retinoid nights/ }))
    expect(onGoToWeek).toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Article' })).getByRole('button', { name: 'Learn' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('leaves out "In your routine" when the active isn’t planned', () => {
    render(<Article article={articleById('basics')!} week={testWeek()} backLabel="Back" onBack={() => {}} onGoToWeek={() => {}} />)
    expect(screen.queryByText('In your routine')).toBeNull()
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
  })
})
