import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ApiError } from '../lib/api'
import { WeekCheckinCard, WeekCheckinSheet } from './WeekCheckin'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

const setup = (kind: 'week1' | 'week4' = 'week1') => {
  const onAnswered = vi.fn()
  const onClose = vi.fn()
  render(<WeekCheckinSheet kind={kind} onAnswered={onAnswered} onClose={onClose} />)
  return { onAnswered, onClose }
}

describe('WeekCheckinSheet', () => {
  afterEach(() => api.mockReset())

  it('sends the answer and the optional note, then thanks', async () => {
    api.mockResolvedValue({ saved: true })
    const { onAnswered, onClose } = setup()
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Somewhat disappointed' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Pause while travelling  ' } })
    fireEvent.click(send)
    expect(await screen.findByRole('status')).toHaveTextContent('Thanks, that helps.')
    expect(api).toHaveBeenCalledWith('feedback', { method: 'POST', body: { kind: 'week1', wouldMiss: 'somewhat', body: 'Pause while travelling' } })
    expect(screen.getByText(/ask again at four weeks/)).toBeInTheDocument()
    expect(onAnswered).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('does not promise another check-in after week 4', async () => {
    api.mockResolvedValue({ saved: true })
    setup('week4')
    expect(screen.getByRole('heading', { name: 'Four weeks in' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await screen.findByRole('status')
    expect(screen.queryByText(/four weeks\./)).not.toBeInTheDocument()
  })

  it('keeps the answer after an error and sends again', async () => {
    api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ saved: true })
    setup()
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
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Thanks'))
  })

  it('still records the answer when closed while sending', async () => {
    let finish!: (v: unknown) => void
    api.mockReturnValue(new Promise((r) => { finish = r }))
    const { onAnswered } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    finish({ saved: true })
    await waitFor(() => expect(onAnswered).toHaveBeenCalled())
  })

  it('comes back with the answer and note when a send fails after closing', async () => {
    let fail!: (e: Error) => void
    api.mockReturnValue(new Promise((_, r) => { fail = r }))
    setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Very disappointed' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep me' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    fail(new Error('offline'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('Keep me')
    expect(screen.getByRole('radio', { name: 'Very disappointed' })).toBeChecked()
  })
})

describe('WeekCheckinCard', () => {
  it('opens the questions or puts them off', () => {
    const onAnswer = vi.fn()
    const onSnooze = vi.fn()
    render(<WeekCheckinCard kind="week4" onAnswer={onAnswer} onSnooze={onSnooze} />)
    expect(screen.getByRole('heading', { name: 'Four weeks in. How’s it going?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onSnooze).toHaveBeenCalledTimes(1)
  })
})
