// url=https://www.figma.com/design/ajsVg5LjRT7Y5D346WMif3/Movie-Night-UX-UI-Baseline?node-id=341-30
// component=WatchlistRow
// source=https://github.com/bberg0330/vibe-coded-apps/blob/main/src/components/WatchlistRow.tsx

import figma from 'figma'

// "Show services" toggles the where-to-watch line; the services themselves come
// from the Watchlist's provider lookup, so the snippet passes the caller's value.
const streamingProp = figma.selectedInstance.getBoolean('Show services', {
  true: '\n  streaming={streaming}',
  false: '',
})

// "On Plex" shows the gold-outlined Plex link badge (03 Screens · 24 D); the
// link itself comes from the caller's Plex lookup (usePlexFilms).
const plexProp = figma.selectedInstance.getBoolean('On Plex', {
  true: '\n  plex={plexFilms.get(entry.movie.tmdbId)}',
  false: '',
})

export default {
  id: 'WatchlistRow',
  imports: ["import { WatchlistRow } from './WatchlistRow'"],
  example: figma.code`<WatchlistRow
  entry={entry}
  addedByName={profileName(entry.profileId)}
  onOpenMovie={onOpenMovie}
  onMarkWatched={onMarkWatched}
  onRemove={onRemove}
  pending={pending}${streamingProp}${plexProp}
/>`,
  metadata: { nestable: true },
}
