import type { Place } from './mode'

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
  'Europe/London': { lat: 51.5, lon: -0.1 },
  'Europe/Paris': { lat: 48.9, lon: 2.4 },
  'Europe/Berlin': { lat: 52.5, lon: 13.4 },
  'Asia/Tokyo': { lat: 35.7, lon: 139.7 },
  'Asia/Seoul': { lat: 37.6, lon: 127.0 },
  'Australia/Sydney': { lat: -33.9, lon: 151.2 },
}

/**
 * Best guess at the user's place from their time zone. Unknown zones fall
 * back to the zone's UTC offset (15° of longitude per hour) at a mid-northern
 * latitude.
 */
export function placeFromTimeZone(timeZone: string | undefined, now: Date = new Date()): Place {
  if (timeZone && ZONES[timeZone]) return ZONES[timeZone]
  const offsetHours = -now.getTimezoneOffset() / 60
  return { lat: 40, lon: Math.max(-180, Math.min(180, offsetHours * 15)) }
}

/** The browser's own time zone, e.g. "America/Chicago". */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}
