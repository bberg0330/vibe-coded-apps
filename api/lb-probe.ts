import type { VercelRequest, VercelResponse } from '@vercel/node'

// TEMPORARY probe for stack PR 6/8 (Letterboxd scraping is permitted for this app):
// can a Vercel function fetch Letterboxd film pages? Lives only on
// chore/letterboxd-fetch-probe; never merged. Identifies itself honestly.
const UA = 'MovieNight/1.0 (household film app; permitted Letterboxd access)'

async function probe(url: string) {
  const started = Date.now()
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow' })
    const html = await res.text()
    return {
      url, status: res.status, finalUrl: res.url, ms: Date.now() - started, bytes: html.length,
      server: res.headers.get('server'), cfMitigated: res.headers.get('cf-mitigated'),
      rating: html.match(/"ratingValue":\s*([\d.]+)/)?.[1] ?? null,
      count: html.match(/"ratingCount":\s*(\d+)/)?.[1] ?? null,
      twitter: html.match(/name="twitter:data2" content="([^"]+)"/)?.[1] ?? null,
      title: html.match(/<title>([^<]*)<\/title>/)?.[1]?.slice(0, 80) ?? null,
    }
  } catch (e) {
    return { url, error: String(e), ms: Date.now() - started }
  }
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  const urls = ['https://letterboxd.com/tmdb/949/', 'https://letterboxd.com/film/the-godfather/', 'https://letterboxd.com/tmdb/1585/']
  const results = []
  for (const url of urls) results.push(await probe(url))
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({ region: process.env.VERCEL_REGION ?? null, results })
}
