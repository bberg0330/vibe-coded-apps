import type { RtScoreData } from './scores'

/** Rotten Tomatoes scores for a test's score cache; override any field. */
export function rt(tomatometer: number | null, popcornmeter: number | null, over: Partial<RtScoreData> = {}): RtScoreData {
  return {
    tomatometer, popcornmeter,
    criticsSentiment: tomatometer === null ? null : tomatometer >= 60 ? 'POSITIVE' : 'NEGATIVE',
    audienceSentiment: popcornmeter === null ? null : popcornmeter >= 60 ? 'POSITIVE' : 'NEGATIVE',
    certifiedFresh: false, verifiedHot: false, ...over,
  }
}
