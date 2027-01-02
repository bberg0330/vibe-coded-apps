import { render, screen } from '@testing-library/react'
import { easiestPlace } from '../music/fretboard'
import { parsePitch } from '../music/pitch'
import { STANDARD_TUNING } from '../music/tuning'
import { Fretboard } from './Fretboard'

const show = (written: string, note: string) =>
  render(
    <Fretboard
      tuning={STANDARD_TUNING}
      place={easiestPlace(parsePitch(written), STANDARD_TUNING)!}
      note={note}
    />,
  )

test('says where the note is, for those who can’t see it', () => {
  show('G5', 'G')
  expect(screen.getByRole('img', { name: 'G: 1st string, 3rd fret' })).toBeInTheDocument()
})

test('marks an open string on its name, with the thinnest string at the top', () => {
  const { container } = show('E5', 'E')
  expect(screen.getByRole('img', { name: 'E: 1st string, no fingers down' })).toBeInTheDocument()
  expect(container.querySelector('.fretboard__dot--open')).toHaveTextContent('E')
  const names = [...container.querySelectorAll('.fretboard__name')].map((name) => name.textContent)
  expect(names.join('')).toBe('EBGDAE')
})
