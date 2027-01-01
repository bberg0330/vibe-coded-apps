// @vitest-environment node
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url))
/** A PNG's width and height, from its header. */
const pngSize = (path: string) => {
  const png = read(path)
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

describe('the home screen icon', () => {
  it('has every size the manifest lists, including one Android can crop', () => {
    const { icons } = JSON.parse(read('public/manifest.webmanifest').toString()) as { icons: { src: string; sizes: string; purpose: string }[] }
    for (const { src, sizes } of icons) expect(pngSize(`public${src}`)).toBe(sizes)
    expect(icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
  })

  it('gives iPhones an Apple touch icon', () => {
    const href = read('index.html').toString().match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1]
    expect(pngSize(`public${href}`)).toBe('180x180')
  })
})
