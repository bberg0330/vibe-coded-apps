import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { WhatsNewSheet } from './WhatsNewSheet'
import type { ReleaseNote } from '../data/releaseNotes'

const release: ReleaseNote = {
  id: 't', date: '2026-11-25', title: 'Now showing', subtitle: 'Two upgrades',
  rows: [
    { glyph: '✓', title: 'One-tap Tonight', body: 'Tap and done.' },
    { icon: 'bell', title: 'Alerts', body: 'Ding!' },
  ],
}

describe('WhatsNewSheet', () => {
  it('is a labelled dialog with the title, the dated subtitle and every row', () => {
    render(<WhatsNewSheet releases={[release]} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Now showing' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveTextContent('Two upgrades · 25 Nov')
    expect(screen.getByText('One-tap Tonight')).toBeInTheDocument()
    expect(screen.getByText('Ding!')).toBeInTheDocument()
  })

  it('closes from Got it, the scrim and Escape, and moves focus inside', async () => {
    const onClose = vi.fn()
    render(<WhatsNewSheet releases={[release]} onClose={onClose} />)
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: "Close what's new", hidden: true }))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  const note = (n: number): ReleaseNote => ({
    id: `r${n}`, date: `2026-12-${String(20 - n).padStart(2, '0')}`, title: `Now showing: release ${n}`, subtitle: `Sub ${n}`,
    rows: [{ glyph: '✓', title: `Feature ${n}`, body: `Body ${n}` }],
  })
  const five = [1, 2, 3, 4, 5].map(note)

  it('catch-up lists the three newest releases with their dates, and "Show 2 more" lists the rest without closing', async () => {
    const onClose = vi.fn()
    render(<WhatsNewSheet kind="catchUp" releases={five} since="2026-12-10" onClose={onClose} />)
    const dialog = screen.getByRole('dialog', { name: 'Now showing: what you missed' })
    expect(dialog).toHaveTextContent('5 new releases since 10 Dec')
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'release 1 19 Dec', 'release 2 18 Dec', 'release 3 17 Dec',
    ])
    expect(screen.queryByText('Feature 4')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show 2 more' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Now showing: what you missed' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(5)
    expect(screen.getByText('Feature 4')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument()
  })

  it('scrolls the first newly listed release into view when the rest are shown', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    render(<WhatsNewSheet kind="catchUp" releases={five} onClose={() => {}} />)
    expect(scroll).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Show 2 more' }))
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('heading', { level: 3, name: /release 4/ }).closest('section'))
  })

  it('catch-up with exactly the cap has no "more" link, and a single release looks like the plain sheet', () => {
    const { unmount } = render(<WhatsNewSheet kind="catchUp" releases={five.slice(0, 3)} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument()
    unmount()
    render(<WhatsNewSheet kind="catchUp" releases={five.slice(0, 1)} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Now showing: release 1' })).toHaveTextContent('Sub 1 · 19 Dec')
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument()
  })

  it('everything lists every release newest first, with no "more" link', () => {
    render(<WhatsNewSheet kind="everything" releases={five} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Now showing: everything new' })).toHaveTextContent('Every release, newest first')
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /Show .* more/ })).not.toBeInTheDocument()
  })
})
