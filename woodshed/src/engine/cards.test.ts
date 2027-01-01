import { cardId, cards } from './cards'

test('ids are stored in the answer log, so their format must not change', () => {
  expect(cards('treble', 'E5 F#4').map(cardId)).toEqual(['treble:E5', 'treble:F#4'])
  expect(cards('bass', 'Bb2').map(cardId)).toEqual(['bass:Bb2'])
})
