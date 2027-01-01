import { lookup as dnsLookup } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import type { IncomingMessage } from 'node:http'
import type { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

/** A page's HTML, or why there is none: the shop refused or failed, or there is no such page. */
export type Fetched = { kind: 'page'; html: string; url: URL } | { kind: 'blocked' } | { kind: 'missing' }

export const MAX_BYTES = 4_000_000
const MAX_REDIRECTS = 4
const TIMEOUT_MS = 8_000

/**
 * Addresses a pasted link must never reach: this machine, private networks
 * and the cloud's own metadata service.
 */
const PRIVATE = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const)
  PRIVATE.addSubnet(net, bits, 'ipv4')
/** The public part of IPv6, minus the ranges that wrap an IPv4 address or are reserved for examples. */
const PUBLIC_V6 = new BlockList()
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6')
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) PRIVATE.addSubnet(net, bits, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !PRIVATE.check(address, 'ipv4')
  return family === 6 && PUBLIC_V6.check(address, 'ipv6') && !PRIVATE.check(address, 'ipv6')
}

/**
 * Looks a host up and refuses it if any address isn't public. The connection
 * uses this same answer, so a host can't pass the check and then point
 * somewhere else.
 */
export const publicLookup =
  (resolve: typeof dnsLookup = dnsLookup): LookupFunction =>
  (host, options, done) => {
    resolve(host, { ...options, all: true }, (error, addresses) => {
      if (error) return done(error, '', 4)
      if (addresses.length === 0 || !addresses.every((a) => isPublicAddress(a.address))) return done(new Error(`${host} isn’t a public address`), '', 4)
      if (options.all) return done(null, addresses)
      done(null, addresses[0].address, addresses[0].family)
    })
  }

/** The link as a safe https address, or null if it isn't a web page link. */
export function pageUrl(link: string, base?: URL): URL | null {
  const text = link.trim()
  if (text.length > 2000) return null
  let url: URL
  try {
    url = new URL(base || /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`, base)
  } catch {
    return null
  }
  if (url.protocol === 'http:') url.protocol = 'https:'
  const host = url.hostname
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
  if (!/^[a-z\d-]+(\.[a-z\d-]+)+$/i.test(host) || isIP(host)) return null
  url.hash = ''
  return url
}

export type PageResponse = { status: number; headers: IncomingMessage['headers']; body: Readable }
export type Get = (url: URL, signal: AbortSignal) => Promise<PageResponse>

const get: Get = (url, signal) =>
  new Promise((resolve, reject) => {
    const headers = {
      'user-agent': 'Mozilla/5.0 (compatible; ProductLinkReader/1.0)',
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'en',
      'accept-encoding': 'gzip, deflate, br',
    }
    request(url, { headers, signal, lookup: publicLookup() }, (res) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: res }))
      .on('error', reject)
      .end()
  })

const DECODERS: Record<string, () => NodeJS.ReadWriteStream & Readable> = {
  gzip: createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
}

/** Reads the body, unzipped, and gives up past `MAX_BYTES` so a huge page can't use up the server. */
async function readBody({ headers, body }: PageResponse): Promise<string> {
  const decoder = DECODERS[String(headers['content-encoding'] ?? '').toLowerCase()]?.()
  if (decoder) body.on('error', (e) => decoder.destroy(e)).pipe(decoder)
  const chunks: Buffer[] = []
  let size = 0
  try {
    for await (const chunk of decoder ?? body) {
      size += (chunk as Buffer).length
      if (size > MAX_BYTES) throw new Error('page too large')
      chunks.push(chunk as Buffer)
    }
  } finally {
    body.destroy()
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Opens a shop page a person pasted, following redirects and checking each hop like the first. */
export async function fetchPage(start: URL, send: Get = get): Promise<Fetched> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  let url = start
  const blocked = (why: unknown): Fetched => {
    console.error(`riseset link: couldn't read ${url.hostname}:`, why)
    return { kind: 'blocked' }
  }
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await send(url, signal)
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        res.body.destroy()
        const next = pageUrl(res.headers.location, url)
        if (!next) return blocked('redirected to an address we don’t open')
        url = next
        continue
      }
      const isPage = res.status === 200 && /html/i.test(res.headers['content-type'] ?? '')
      if (isPage) return { kind: 'page', html: await readBody(res), url }
      res.body.destroy()
      return [200, 404, 410].includes(res.status) ? { kind: 'missing' } : blocked(`status ${res.status}`)
    }
    return blocked('too many redirects')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOTFOUND') return { kind: 'missing' }
    return blocked(error instanceof Error ? error.message : error)
  }
}
