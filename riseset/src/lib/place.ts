/** Where the user roughly is; only used to time sunrise and sunset. */
export type Place = { lat: number; lon: number }

/**
 * Approximate locations for common time zones, so sunrise and sunset can be
 * estimated without asking for location permission. Accuracy within about
 * half an hour is plenty for a colour theme.
 */
const ZONES: Record<string, Place> = {
  'America/New_York': { lat: 40.7, lon: -74.0 },
  'America/Detroit': { lat: 42.3, lon: -83.0 },
  'America/Chicago': { lat: 41.9, lon: -87.6 },
  'America/Denver': { lat: 39.7, lon: -105.0 },
  'America/Phoenix': { lat: 33.4, lon: -112.1 },
  'America/Los_Angeles': { lat: 34.1, lon: -118.2 },
  'America/Anchorage': { lat: 61.2, lon: -149.9 },
  'Pacific/Honolulu': { lat: 21.3, lon: -157.9 },
  'America/Toronto': { lat: 43.7, lon: -79.4 },
  'America/Vancouver': { lat: 49.3, lon: -123.1 },
  'America/Mexico_City': { lat: 19.4, lon: -99.1 },
  'America/Sao_Paulo': { lat: -23.6, lon: -46.6 },
  'America/Argentina/Buenos_Aires': { lat: -34.6, lon: -58.4 },
  'Europe/London': { lat: 51.5, lon: -0.1 },
  'Europe/Paris': { lat: 48.9, lon: 2.4 },
  'Europe/Berlin': { lat: 52.5, lon: 13.4 },
  'Africa/Johannesburg': { lat: -26.2, lon: 28.0 },
  'Asia/Tokyo': { lat: 35.7, lon: 139.7 },
  'Asia/Seoul': { lat: 37.6, lon: 127.0 },
  'Australia/Sydney': { lat: -33.9, lon: 151.2 },
  'Australia/Melbourne': { lat: -37.8, lon: 145.0 },
  'Australia/Brisbane': { lat: -27.5, lon: 153.0 },
  'Australia/Perth': { lat: -31.95, lon: 115.9 },
  'Pacific/Auckland': { lat: -36.8, lon: 174.8 },
}

const SOUTHERN_PREFIXES = ['Australia/', 'Antarctica/', 'Pacific/Auckland', 'Pacific/Chatham', 'Africa/Johannesburg', 'America/Argentina/', 'America/Santiago', 'America/Montevideo', 'America/Sao_Paulo']

/** The zone's standard UTC offset in hours (January vs July, whichever is smaller, so daylight saving doesn't shift it). */
export function standardOffsetHours(timeZone: string, year: number): number | undefined {
  const offsetAt = (month: number) => {
    try {
      const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
        .formatToParts(new Date(Date.UTC(year, month, 1, 12)))
        .find((p) => p.type === 'timeZoneName')?.value
      const m = name?.match(/GMT([+-])(\d{2}):?(\d{2})?/)
      if (!m) return name === 'GMT' ? 0 : undefined
      return (m[1] === '-' ? -1 : 1) * (Number(m[2]) + Number(m[3] ?? 0) / 60)
    } catch {
      return undefined
    }
  }
  const jan = offsetAt(0)
  const jul = offsetAt(6)
  if (jan === undefined || jul === undefined) return undefined
  return Math.min(jan, jul)
}

/**
 * Best guess at the user's place from their time zone. Unknown zones fall
 * back to the zone's standard UTC offset (15° of longitude per hour), at a
 * mid latitude in the zone's hemisphere.
 */
export function placeFromTimeZone(timeZone: string | undefined, now: Date = new Date()): Place {
  if (timeZone && ZONES[timeZone]) return ZONES[timeZone]
  const offset = (timeZone ? standardOffsetHours(timeZone, now.getFullYear()) : undefined) ?? -now.getTimezoneOffset() / 60
  const southern = !!timeZone && SOUTHERN_PREFIXES.some((p) => timeZone.startsWith(p))
  return { lat: southern ? -35 : 40, lon: Math.max(-180, Math.min(180, offset * 15)) }
}

/** The browser's own time zone, e.g. "America/Chicago". */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}
