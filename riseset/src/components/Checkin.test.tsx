import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ApiError } from '../lib/api'
import { CheckinCard } from './Checkin'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const setup = (kind: 'week1' | 'week4' = 'week1') => {
  const onAnswered = vi.fn()
  const onSnooze = vi.fn()
  render(<CheckinCard kind={kind} onAnswered={onAnswered} onSnooze={onSnooze} />)
  return { onAnswered, onSnooze }
}

describe('CheckinCard', () => {
  afterEach(() => api.mockReset())

  it('sends the answer and the optional note, then thanks and hides the card on Done', async () => {
    api.mockResolvedValue({ saved: true })
    const { onAnswered } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Somewhat disappointed' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Pause while travelling  ' } })
    fireEvent.click(send)
    expect(await screen.findByRole('status')).toHaveTextContent('Thanks, that helps.')
    expect(api).toHaveBeenCalledWith('feedback', { method: 'POST', body: { kind: 'week1', wouldMiss: 'somewhat', body: 'Pause while travelling' } })
    expect(screen.getByText(/ask again at four weeks/)).toBeInTheDocument()
    expect(onAnswered).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onAnswered).toHaveBeenCalled()
  })

  it('does not promise another check-in after week 4', async () => {
    api.mockResolvedValue({ saved: true })
    setup('week4')
    expect(screen.getByRole('heading', { name: 'Four weeks in. How’s it going?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByRole('status')
    expect(screen.queryByText(/four weeks\./)).not.toBeInTheDocument()
  })

  it('keeps the answer after an error and sends again', async () => {
    api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ saved: true })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Not disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t send that')
    expect(screen.getByRole('radio', { name: 'Not disappointed' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('status')
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('treats an already-answered check-in as done', async () => {
    api.mockRejectedValue(new ApiError('duplicate', 409))
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Thanks'))
  })

  it('Not now snoozes without sending', () => {
    const { onSnooze } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onSnooze).toHaveBeenCalled()
    expect(api).not.toHaveBeenCalled()
  })
})
