import rtFresh from '../assets/scores/rt-fresh.svg'
import rtRotten from '../assets/scores/rt-rotten.svg'
import rtCertifiedFresh from '../assets/scores/rt-certified-fresh.svg'
import rtPopcornPositive from '../assets/scores/rt-popcorn-positive.svg'
import rtPopcornSpilled from '../assets/scores/rt-popcorn-spilled.svg'
import rtVerifiedHot from '../assets/scores/rt-verified-hot.svg'
import imdbLogo from '../assets/scores/imdb.svg'
import metacriticLogo from '../assets/scores/metacritic.svg'
import { scoreText } from '../data/scoreBlend'
import type { RtScoreData, ScoreData } from '../data/scores'

/** A logo as drawn in a row: the official file, scaled to `height` points tall. */
export type ScoreLogo = { src: string; height: number; name: string }

/**
 * RT's own line, used only when its page gives no sentiment: 60% and up is fresh
 * (positive), below is rotten (spilled).
 */
const FRESH_LINE = 60

/**
 * The Tomatometer's mark. Certified Fresh and Fresh/Rotten follow the flags on
 * Rotten Tomatoes' own page, not our own reading of the number.
 */
export function tomatometerMark(rt: RtScoreData): ScoreLogo {
  if (rt.certifiedFresh) return { src: rtCertifiedFresh, height: 36, name: 'certified-fresh' }
  const rotten = rt.criticsSentiment
    ? rt.criticsSentiment === 'NEGATIVE'
    : rt.tomatometer !== null && rt.tomatometer < FRESH_LINE
  return rotten
    ? { src: rtRotten, height: 28, name: 'rotten' }
    : { src: rtFresh, height: 28, name: 'fresh' }
}

/** The Popcornmeter's mark: Verified Hot, else positive or spilled from RT's audience sentiment. */
export function popcornmeterMark(rt: RtScoreData): ScoreLogo {
  if (rt.verifiedHot) return { src: rtVerifiedHot, height: 36, name: 'verified-hot' }
  const spilled = rt.audienceSentiment
    ? rt.audienceSentiment === 'NEGATIVE'
    : rt.popcornmeter !== null && rt.popcornmeter < FRESH_LINE
  return spilled
    ? { src: rtPopcornSpilled, height: 28, name: 'spilled' }
    : { src: rtPopcornPositive, height: 28, name: 'positive' }
}

// Capped so the Rotten Tomatoes pair leads (Figma: 18 and 26pt tall).
const IMDB: ScoreLogo = { src: imdbLogo, height: 18, name: 'imdb' }
const METACRITIC: ScoreLogo = { src: metacriticLogo, height: 26, name: 'metacritic' }

type Row = { name: string; source: string; value: string | null; logo: ScoreLogo }

/**
 * Every public score for a film, each on its site's own scale: Tomatometer and
 * Popcornmeter, then IMDb and Metacritic (`omdb`). A missing score shows "—".
 * Logos are decorative; the source name sits beside each.
 * Figma: 03 Screens · 26 · Scores, Scores sheet rows (517:9887).
 */
export function ScoreRows({ rt, omdb }: { rt: RtScoreData; omdb: ScoreData }) {
  const imdb = omdb.audience ?? null
  const metacritic = omdb.critic ?? null
  const rows: Row[] = [
    { name: 'Tomatometer', source: 'Rotten Tomatoes · % of critics', value: rt.tomatometer !== null ? scoreText.percent(rt.tomatometer) : null, logo: tomatometerMark(rt) },
    { name: 'Popcornmeter', source: 'Rotten Tomatoes · % of audience', value: rt.popcornmeter !== null ? scoreText.percent(rt.popcornmeter) : null, logo: popcornmeterMark(rt) },
    // IMDb is stored ×10 to share the critic score's scale; shown on IMDb's own.
    { name: 'IMDb', source: 'Everyone · out of 10', value: imdb !== null ? scoreText.imdb(imdb) : null, logo: IMDB },
    { name: 'Metacritic', source: 'Critics · out of 100', value: metacritic !== null ? scoreText.metacritic(metacritic) : null, logo: METACRITIC },
  ]
  return (
    <ul className="score-rows">
      {rows.map((row) => (
        <li className="score-row" key={row.name}>
          <span className={row.logo.height > 32 ? 'score-logo score-logo-badge' : 'score-logo'}>
            <img src={row.logo.src} height={row.logo.height} alt="" data-logo={row.logo.name} />
          </span>
          <span className="score-labels">
            <span className="score-name">{row.name}</span>
            <span className="score-source">{row.source}</span>
          </span>
          {row.value !== null
            ? <span className="score-value">{row.value}</span>
            : <span className="score-value score-missing"><span aria-hidden="true">—</span><span className="sr-only">No score</span></span>}
        </li>
      ))}
    </ul>
  )
}
