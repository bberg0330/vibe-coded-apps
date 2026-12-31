import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FEEDBACK_MAX, SendFeedback } from './SendFeedback'

const api = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), api }))

describe('SendFeedback', () => {
  afterEach(() => api.mockReset())

  async function openSheet() {
    render(<SendFeedback screen="learn" />)
    fireEvent.click(screen.getByRole('button', { name: /Send feedback/ }))
  }

  it('needs a topic and some text before Send works', async () => {
    await openSheet()
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'An idea' }))
    expect(send).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Your feedback' }), { target: { value: '   ' } })
    expect(send).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Your feedback' }), { target: { value: 'Dark mode toggle' } })
    expect(send).toBeEnabled()
    expect(screen.getByText('16 / 1,000')).toBeInTheDocument()
  })

  it('caps the note at 1,000 characters', async () => {
    await openSheet()
    expect(screen.getByRole('textbox', { name: 'Your feedback' })).toHaveAttribute('maxlength', String(FEEDBACK_MAX))
  })

  it('sends the topic, note and context, then thanks you', async () => {
    api.mockResolvedValue({ saved: true })
    document.documentElement.dataset.mode = 'night'
    await openSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Something’s broken' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your feedback' }), { target: { value: '  Two retinal nights in a row  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Thanks, that helps.')).toBeInTheDocument()
    expect(api).toHaveBeenCalledWith('feedback', {
      method: 'POST',
      body: {
        kind: 'note',
        topic: 'broken',
        body: 'Two retinal nights in a row',
        context: { screen: 'learn', version: expect.any(String), userAgent: navigator.userAgent, mode: 'night', standalone: false },
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByText('Thanks, that helps.')).not.toBeInTheDocument())
  })

  it('keeps the note and offers Try again when sending fails', async () => {
    api.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ saved: true })
    await openSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Your feedback' }), { target: { value: 'Hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t send that. Your note is still here, so try again.')
    expect(screen.getByRole('textbox', { name: 'Your feedback' })).toHaveValue('Hello')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Thanks, that helps.')).toBeInTheDocument()
  })
})
