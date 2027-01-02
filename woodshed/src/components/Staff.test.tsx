import { render, screen, waitFor } from '@testing-library/react'
import { parsePitch } from '../music/pitch'
import type { Score } from '../notation/score'
import { Staff } from './Staff'

// VexFlow can't draw in jsdom. What it is asked to draw is tested in layout.test.ts.
const { engrave, loadMusicFont } = vi.hoisted(() => ({ engrave: vi.fn(), loadMusicFont: vi.fn() }))
vi.mock('../notation/engrave', () => ({ engrave, loadMusicFont }))

beforeEach(() => {
  loadMusicFont.mockResolvedValue(undefined)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1100)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(370)
  const style = document.createElement('style')
  style.textContent =
    '.staff { --staff-space: 34px; --staff-hands: 46px; line-height: 38px; padding: 0 34px }'
  document.head.append(style)
  return () => {
    style.remove()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  }
})

const score: Score = {
  staff: 'treble',
  measures: [
    [
      { pitch: parsePitch('E5'), mark: 'right' },
      { pitch: parsePitch('F5'), mark: 'current', playedInstead: parsePitch('G5') },
      { pitch: parsePitch('G5'), label: 'G' },
    ],
  ],
}

test('marks the notes once the music is drawn', async () => {
  const { container } = render(<Staff score={score} label="Three notes" />)
  expect(container.querySelector('.staff__check')).toBeNull()

  await screen.findByText('G')
  expect(engrave).toHaveBeenCalledWith(expect.any(SVGGElement), expect.objectContaining({ space: 34 }))
  for (const mark of ['check', 'column', 'pointer', 'cross']) {
    expect(container.querySelectorAll(`.staff__${mark}`)).toHaveLength(1)
  }
})

test('tells a screen reader what the music is', () => {
  render(<Staff score={score} label="Note 2 of 3" />)
  expect(screen.getByRole('img', { name: 'Note 2 of 3' })).toBeInTheDocument()
})

test('names the hands on a grand staff when a lesson asks for it', async () => {
  const measures = [[{ pitch: parsePitch('C4'), staff: 'bass', label: 'C' }]] as const
  const { container, rerender } = render(
    <Staff score={{ staff: 'grand', measures, showsHands: true }} label="Middle C" />,
  )
  await screen.findByText('Right')
  expect(screen.getByText('Left')).toBeInTheDocument()

  rerender(<Staff score={{ staff: 'grand', measures }} label="Middle C" />)
  expect(container.querySelector('.staff__hand')).toBeNull()
})

test('says whether the music could load, and tries again when shown anew', async () => {
  loadMusicFont.mockRejectedValue(new Error('offline'))
  const onLoaded = vi.fn()
  const onLoadFailed = vi.fn()
  const staff = <Staff score={score} label="Two notes" onLoaded={onLoaded} onLoadFailed={onLoadFailed} />
  const { unmount } = render(staff)
  await waitFor(() => expect(onLoadFailed).toHaveBeenCalledOnce())
  expect(onLoaded).not.toHaveBeenCalled()
  unmount()

  loadMusicFont.mockResolvedValue(undefined)
  render(staff)
  await waitFor(() => expect(onLoaded).toHaveBeenCalledOnce())
})
