// @vitest-environment node
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { fetchPage, isPublicAddress, MAX_BYTES, pageUrl, publicLookup, type Get } from './fetchPage'

const html = (body: string | Buffer, headers = {}) => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }, body: Readable.from([Buffer.from(body)]) })
const status = (code: number, headers = {}) => ({ status: code, headers, body: Readable.from([]) })
const start = new URL('https://shop.com/p/serum')

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => void vi.restoreAllMocks())

describe('which links can be opened', () => {
  it('takes a link with or without https', () => {
    expect(pageUrl(' shop.com/p/serum#reviews ')?.href).toBe('https://shop.com/p/serum')
    expect(pageUrl('http://shop.com/p/serum')?.href).toBe('https://shop.com/p/serum')
  })

  it.each(['file:///etc/passwd', 'ftp://shop.com/x', 'javascript://shop.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://2130706433/x', 'https://0x7f.1/x', 'https://[::1]/x', 'https://shop.com:8080/x', 'https://me:pw@shop.com/x', 'retinol serum', ''])(
    'refuses %s',
    (link) => expect(pageUrl(link)).toBeNull(),
  )

  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '64:ff9b::a00:1', '2002:7f00:1::', 'nonsense'])(
    'treats %s as private',
    (address) => expect(isPublicAddress(address)).toBe(false),
  )

  it.each(['151.101.1.1', '172.32.0.1', '2606:4700::1111'])('treats %s as public', (address) => expect(isPublicAddress(address)).toBe(true))

  it('refuses a public name that points somewhere private', () => {
    const resolveTo = (...addresses: string[]) => ((_: string, __: unknown, done: (e: null, a: unknown) => void) => done(null, addresses.map((address) => ({ address, family: 4 })))) as never
    const done = vi.fn()
    publicLookup(resolveTo('151.101.1.1', '169.254.169.254'))('evil.com', {}, done)
    expect(done.mock.calls[0][0]).toBeInstanceOf(Error)
    publicLookup(resolveTo('151.101.1.1'))('shop.com', {}, done)
    expect(done.mock.calls[1]).toEqual([null, '151.101.1.1', 4])
  })
})

describe('opening a page', () => {
  it('reads a page, zipped or not', async () => {
    expect(await fetchPage(start, async () => html('<p>é</p>'))).toMatchObject({ kind: 'page', html: '<p>é</p>' })
    expect(await fetchPage(start, async () => html(gzipSync('<p>é</p>'), { 'content-encoding': 'gzip' }))).toMatchObject({ kind: 'page', html: '<p>é</p>' })
  })

  it('follows a redirect, but not to an address it wouldn’t open itself', async () => {
    const via = (location: string): Get => async (url) => (url.href === start.href ? status(302, { location }) : html('moved'))
    expect(await fetchPage(start, via('/p/new'))).toMatchObject({ kind: 'page', url: new URL('https://shop.com/p/new') })
    expect(await fetchPage(start, via('http://169.254.169.254/latest'))).toEqual({ kind: 'blocked' })
    expect(await fetchPage(start, via(start.href))).toEqual({ kind: 'blocked' })
  })

  it('tells a refusal from a page that isn’t there', async () => {
    for (const code of [403, 429, 503]) expect(await fetchPage(start, async () => status(code))).toEqual({ kind: 'blocked' })
    for (const code of [404, 410]) expect(await fetchPage(start, async () => status(code))).toEqual({ kind: 'missing' })
    expect(await fetchPage(start, async () => status(200, { 'content-type': 'application/pdf' }))).toEqual({ kind: 'missing' })
    expect(await fetchPage(start, async () => { throw Object.assign(new Error('no host'), { code: 'ENOTFOUND' }) })).toEqual({ kind: 'missing' })
    expect(await fetchPage(start, async () => { throw new Error('timed out') })).toEqual({ kind: 'blocked' })
  })

  it('gives up on a huge page, even one that is small until unzipped', async () => {
    const huge = 'x'.repeat(MAX_BYTES + 1)
    expect(await fetchPage(start, async () => html(huge))).toEqual({ kind: 'blocked' })
    expect(await fetchPage(start, async () => html(gzipSync(huge), { 'content-encoding': 'gzip' }))).toEqual({ kind: 'blocked' })
  })
})
