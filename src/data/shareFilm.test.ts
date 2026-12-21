import { describe, it, expect, vi } from 'vitest'
import { filmShareText, filmShareUrl, shareFilm } from './shareFilm'

const heat = { tmdbId: 949, title: 'Heat', year: 1995 }

describe('film share link', () => {
  it('is the film screen’s deep link on this origin', () => {
    expect(filmShareUrl(heat, 'https://movie.example')).toBe('https://movie.example/#/movie/heat-949')
    expect(filmShareUrl({ tmdbId: 1, title: "Ocean's Eleven" }, 'https://x.test')).toBe('https://x.test/#/movie/oceans-eleven-1')
  })

  it('says the title and year only', () => {
    expect(filmShareText(heat)).toBe('Heat (1995) on Movie Night')
    expect(filmShareText({ title: 'Heat', year: null })).toBe('Heat on Movie Night')
  })
})

describe('shareFilm', () => {
  it('uses the share sheet when there is one', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn()
    expect(await shareFilm(heat, { share, writeText })).toBe('shared')
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'Heat', text: 'Heat (1995) on Movie Night', url: expect.stringContaining('#/movie/heat-949') }))
    expect(writeText).not.toHaveBeenCalled()
  })

  it('treats closing the share sheet as cancelled, and copies nothing', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'))
    const writeText = vi.fn()
    expect(await shareFilm(heat, { share, writeText })).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    expect(await shareFilm(heat, { writeText })).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#/movie/heat-949'))
  })

  it('copies the link when the share sheet itself errors', async () => {
    const share = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    const writeText = vi.fn().mockResolvedValue(undefined)
    expect(await shareFilm(heat, { share, writeText })).toBe('copied')
  })

  it('fails when nothing can send or copy it', async () => {
    expect(await shareFilm(heat, {})).toBe('failed')
    expect(await shareFilm(heat, { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).toBe('failed')
  })
})
