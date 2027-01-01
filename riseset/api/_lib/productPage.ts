/** What a shop's product page says, before anyone checks it. */
export type ProductPage = { name: string; brand: string | null; ingredients: string | null }

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v])

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', reg: '', trade: '', bull: '•', middot: '·', eacute: 'é', egrave: 'è' }

function decode(text: string): string {
  return text.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
  })
}

/** One line of plain text, cut to what the shelf can store. */
const clean = (text: unknown, max: number): string =>
  typeof text === 'string' ? decode(text.slice(0, max * 5).replace(/<[^>]*>/g, '')).replace(/[®™]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim() : ''

/** The parts of a page this file reads. */
type Scan = {
  /** The visible text, one line per block. */
  lines: string[]
  /** Structured data blocks, unparsed. */
  data: string[]
  /** For shops without structured data: the sharing title, or Amazon's `productTitle`. */
  title: string
}

const HIDDEN = /^<(script|style|noscript|template|svg)\b/i
const INLINE = /^<\/?(a|b|i|u|em|strong|span|sup|sub|small|mark|font)\b/i

/**
 * Walks the page once, front to back. Anyone can paste a link to a page built
 * to be slow, so nothing here may search the same text twice.
 */
function scan(html: string): Scan {
  const data: string[] = []
  const text: string[] = []
  let ogTitle = ''
  /** Where Amazon's title may start: it repeats the id on a hidden field. */
  const amazonTitles: number[] = []
  let at = 0
  while (at < html.length) {
    const open = html.indexOf('<', at)
    text.push(html.slice(at, open < 0 ? undefined : open).replace(/\s+/g, ' '))
    if (open < 0) break
    const comment = html.startsWith('<!--', open)
    const close = comment ? html.indexOf('-->', open) : html.indexOf('>', open)
    if (close < 0) break
    at = close + (comment ? 3 : 1)
    if (comment) continue

    const tag = html.slice(open, Math.min(at, open + 1000))
    const hidden = tag.match(HIDDEN)?.[1]
    if (hidden) {
      const end = new RegExp(`</${hidden}`, 'gi')
      end.lastIndex = at
      const found = end.exec(html)
      if (!found) break
      if (tag.includes('application/ld+json')) data.push(html.slice(at, found.index))
      at = found.index
      text.push('\n')
    } else if (/^<meta\b/i.test(tag) && /["']og:title["']/i.test(tag)) {
      const content = tag.match(/content="([^"]*)"|content='([^']*)'/i)
      ogTitle ||= (content?.[1] ?? content?.[2] ?? '').split(' | ')[0]
    } else if (/\bid=["']productTitle["']/i.test(tag)) {
      text.push('\n')
      if (amazonTitles.length < 5) amazonTitles.push(text.length)
    } else if (!INLINE.test(tag)) {
      // CeraVe labels its list only in the markup, so an "ingredients" class counts as a heading.
      const label = tag.match(/(?:class|id)=["'][^"']*?(inactive)?[-_ ]?ingredients?/i)
      text.push(label ? `\n${label[1] ?? ''} ingredients\n` : '\n')
    }
  }
  const title = clean(ogTitle, 120) || (amazonTitles.map((i) => clean(text[i], 120)).find(Boolean) ?? '')
  return { lines: decode(text.join('')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean), data, title }
}

/** The page's own product from its structured data. Lists of other products are ignored. */
function structuredProduct(blocks: string[]): Json | null {
  for (const block of blocks) {
    let data: unknown
    try {
      // Shops leave raw line breaks inside strings, which JSON doesn't allow.
      data = JSON.parse(block.replace(/[\u0000-\u001f]+/g, ' '))
    } catch {
      continue
    }
    const nodes = list(data).filter(isObject)
    const candidates = nodes.flatMap((n) => [n, ...list(n['@graph']), ...list(n.mainEntity)]).filter(isObject)
    const product = candidates.find((n) => list(n['@type']).some((t) => t === 'Product' || t === 'ProductGroup'))
    if (product) return product
  }
  return null
}

function structuredIngredients(product: Json): string | null {
  const property = list(product.additionalProperty).filter(isObject).find((p) => typeof p.name === 'string' && /ingredients$/i.test(p.name) && !/key|inactive/i.test(p.name))
  const text = list(property?.value).filter((v) => typeof v === 'string').join(',')
  return text ? clean(text, MAX_INGREDIENTS) : null
}

const MAX_INGREDIENTS = 10_000
/** How many lines after an "Ingredients" heading the list may start. */
const HEADING_REACH = 6
/** Nearly every list has one of these, and menus and reviews don't read like one. */
const COMMON = /\b(aqua|water|glycerin|phenoxyethanol|dimethicone|glycol|tocopherol|xanthan gum|disodium edta|oil|sodium \w+)\b/i

const looksLikeList = (line: string) => {
  if (line.length > MAX_INGREDIENTS) return false
  const entries = line.split(/[,;•]/)
  return entries.length >= 5 && COMMON.test(line) && line.length / entries.length < 45
}

/**
 * The ingredients list from the page's text: only a list under an
 * "Ingredients" heading, never the rest of the page. CeraVe's menu, for one,
 * links to "salicylic acid" on a cream that has none. US drug labels keep the
 * actives apart, so an "Active ingredient" line is put in front.
 */
function ingredientsInText(lines: string[]): string | null {
  const lists = lines.flatMap((line, i) => {
    if (!looksLikeList(line)) return []
    const near = lines.slice(Math.max(0, i - HEADING_REACH), i).reverse()
    const headings = near.filter((l) => l.length < 80 && /ingredient/i.test(l))
    const heading = /^[^,]{0,30}ingredients?\b/i.test(line) ? '' : headings.find((l) => /inactive/i.test(l)) ?? headings[0]
    return heading === undefined ? [] : [`${heading}\n${line}`]
  })
  const longest = lists.sort((a, b) => b.length - a.length)[0]
  if (!longest) return null
  const at = lines.findIndex((l) => l.length < 200 && /^active ingredients?\b/i.test(l))
  const active = at < 0 ? [] : lines.slice(at, at + 3).filter((l) => l.length < 200)
  return [...active, longest].join('\n').slice(0, MAX_INGREDIENTS)
}

/** Drops a brand repeated at the front of the name: the shelf shows it separately. */
const withoutBrand = (name: string, brand: string | null) =>
  brand && name.toLowerCase().startsWith(`${brand.toLowerCase()} `) ? name.slice(brand.length).replace(/^[\s:–-]+/, '') : name

/** Reads a product page, or null when it doesn't look like one. */
export function readProductPage(html: string): ProductPage | null {
  const { lines, data, title } = scan(html)
  const product = structuredProduct(data)
  const ingredients = (product && structuredIngredients(product)) || ingredientsInText(lines)
  if (!product && !ingredients) return null
  const maker = product?.brand ?? product?.manufacturer
  const brand = clean(isObject(maker) ? maker.name : maker, 80) || null
  return { name: withoutBrand(clean(product?.name, 120) || title, brand), brand, ingredients }
}

/** A readable name from a link's path, for shops that don't let us open the page. */
export function nameFromLink(url: URL): string {
  const names = url.pathname.split('/').map((part) => {
    let text = part
    try {
      text = decodeURIComponent(part)
    } catch {
      // Not valid encoding: use it as written.
    }
    return text
      .replace(/\.\w{2,5}$/, '')
      .split(/[-_+\s]+/)
      .filter((w) => w && !/^[a-z]*\d{5,}$/i.test(w))
  })
  const words = names.sort((a, b) => b.length - a.length)[0] ?? []
  if (words.length < 2) return ''
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 120).trim()
}

/** Whether a link's path is shaped like a shop's product page. */
export const isProductPath = (url: URL): boolean => /\/(products?|p|dp|pd|prd|item)\/[^/]/i.test(url.pathname)
