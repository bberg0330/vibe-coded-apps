import { activesNamed, isOtherHalf, isSelection, listEntries } from '../../src/lib/ingredients.js'
import { BRAND_MAX, NAME_MAX } from './store.js'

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
  /** The page's own sharing tags call it a product. */
  isProduct: boolean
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
  let isProduct = false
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
    } else if (/^<meta\b/i.test(tag) && /["']og:type["']/i.test(tag)) {
      isProduct ||= /content=["'](og:)?product/i.test(tag)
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
  const title = clean(ogTitle, NAME_MAX) || (amazonTitles.map((i) => clean(text[i], NAME_MAX)).find(Boolean) ?? '')
  return { lines: decode(text.join('')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean), data, title, isProduct }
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
    const product = candidates.find((n) => list(n['@type']).some((t) => typeof t === 'string' && /(^|\/)Product(Group)?$/.test(t)))
    if (product) return product
  }
  return null
}

function structuredIngredients(product: Json): string | null {
  const property = list(product.additionalProperty).filter(isObject).find((p) => typeof p.name === 'string' && /^((product|full) )?ingredients( list)?$/i.test(p.name))
  const text = list(property?.value).filter((v) => typeof v === 'string').join(',')
  return text ? clean(text, MAX_INGREDIENTS) : null
}

const MAX_INGREDIENTS = 10_000
/** How many lines after an "Ingredients" heading the list may start, and how many after it are checked. */
const REACH = 6
/** The most lines and text between a drug label's active ingredient and its other ingredients. */
const LABEL_LINES = 60
/** Nearly every list has one of these, and menus and reviews don't read like one. */
const COMMON = /\b(aqua|water|eau|glycerin|phenoxyethanol|dimethicone|glycol|tocopherol|xanthan gum|disodium edta|oil(?![- ]free)|sodium \w+)\b/i

const isHeading = (line: string) => line.length < 80 && /ingr[eé]dients?\b/i.test(line)

const looksLikeList = (line: string) => {
  if (line.length > MAX_INGREDIENTS) return false
  const entries = listEntries(line)
  return entries.length >= 5 && COMMON.test(line) && line.length / entries.length < 45
}

/** A list with one ingredient to a line, from just after its heading. */
function stackedList(lines: string[], from: number): { text: string; end: number } | null {
  let end = from
  while (end < lines.length && end - from < 150 && lines[end].length < 60 && !isHeading(lines[end]) && !/[.!?:]$/.test(lines[end])) end++
  const text = lines.slice(from, end).join(', ')
  return end - from >= 5 && looksLikeList(text) ? { text, end } : null
}

/**
 * The ingredients list from the page's text: only a list under an
 * "Ingredients" heading, never the rest of the page. CeraVe's menu, for one,
 * links to "salicylic acid" on a cream that has none.
 *
 * Null whenever it isn't clear that this is the product's own whole list:
 * several different lists, or a strong active named right beside it.
 */
function ingredientsInText(lines: string[]): string | null {
  const found = new Map<string, string>()
  const add = (start: number, end: number, body: string, labels: string[]) => {
    if (isSelection([...labels, body].join('\n'))) return
    const text = labels.some(isOtherHalf) || isOtherHalf(body.slice(0, 40)) ? drugLabel(lines, start, body, labels) : body
    const beside = lines.slice(end, end + REACH).filter((l) => !looksLikeList(l)).join('\n')
    const unclear = text === null || activesNamed(beside).some((c) => !activesNamed(text).includes(c))
    found.set(body.toLowerCase().replace(/[^a-z\d]/g, ''), unclear ? '' : text)
  }
  for (let i = 0; i < lines.length; i++) {
    const labels = lines.slice(Math.max(0, i - REACH), i).filter(isHeading)
    if (looksLikeList(lines[i])) {
      if (labels.length === 0 && !/^[^,]{0,30}ingr[eé]dients?\b/i.test(lines[i])) continue
      let end = i + 1
      let body = lines[i]
      // A line break in the middle of a list leaves a comma at the end of the line.
      while (/,$/.test(body) && end < lines.length && body.length < MAX_INGREDIENTS) body += ` ${lines[end++]}`
      add(i, end, body, labels)
      i = end - 1
    } else if (i > 0 && isHeading(lines[i - 1]) && !isHeading(lines[i])) {
      const stacked = stackedList(lines, i)
      if (!stacked) continue
      add(i, stacked.end, stacked.text, labels)
      i = stacked.end - 1
    }
  }
  return found.size === 1 ? [...found.values()][0].slice(0, MAX_INGREDIENTS) || null : null
}

/** A US or Canadian drug label lists its actives apart, so everything from there on counts. */
function drugLabel(lines: string[], list: number, body: string, labels: string[]): string | null {
  const before = lines.slice(Math.max(0, list - LABEL_LINES), list)
  const at = before.findIndex((l) => l.length < 200 && /^(active|medicinal)\b/i.test(l))
  if (at < 0) return null
  return [...before.slice(at), ...labels, body].join('\n')
}

/** Drops a brand repeated at the front of the name: the shelf shows it separately. */
const withoutBrand = (name: string, brand: string | null) =>
  brand && name.toLowerCase().startsWith(`${brand.toLowerCase()} `) ? name.slice(brand.length).replace(/^[\s:–-]+/, '') : name

/** Reads a product page, or null when it doesn't look like one. */
export function readProductPage(html: string, url: URL): ProductPage | null {
  const { lines, data, title, isProduct } = scan(html)
  const product = structuredProduct(data)
  if (!product && !isProduct && !isProductPath(url)) return null
  const maker = product?.brand ?? product?.manufacturer
  const brand = clean(isObject(maker) ? maker.name : maker, BRAND_MAX) || null
  const ingredients = (product && structuredIngredients(product)) || ingredientsInText(lines)
  return { name: withoutBrand(clean(product?.name, NAME_MAX) || title, brand), brand, ingredients }
}

const PRODUCT_PATH = /\/(products?|p|dp|pd|prd|item)\/([^/]+)/i
/** Whether a link's path is shaped like a shop's product page. */
const isProductPath = (url: URL): boolean => PRODUCT_PATH.test(url.pathname)

/** The words in one part of a link, without file endings and product codes. */
function pathWords(part: string): string[] {
  let text = part
  try {
    text = decodeURIComponent(part)
  } catch {
    // Not valid encoding: use it as written.
  }
  return text
    .replace(/\.[a-z]{3,5}$/i, '')
    .split(/[-_+\s]+/)
    .filter((w) => w && !/^([a-z]*\d{5,}|B0[A-Z\d]{8})$/i.test(w))
}

/** A readable name from a link's path, for shops that don't let us open the page. */
export function nameFromLink(url: URL): string {
  const own = pathWords(url.pathname.match(PRODUCT_PATH)?.[2] ?? '')
  const longest = url.pathname.split('/').map(pathWords).sort((a, b) => b.length - a.length)[0] ?? []
  const words = own.some((w) => /[a-z]{3}/i.test(w)) ? own : longest.length > 1 ? longest : []
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, NAME_MAX).trim()
}
