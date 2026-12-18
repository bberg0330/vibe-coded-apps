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

// The Plex link badge (03 Screens · 24 D) is an instance override, not a
// component property, so the snippet always passes the caller's Plex lookup
// (usePlexFilms); it is undefined for films not on Plex.

export default {
  id: 'WatchlistRow',
  imports: ["import { WatchlistRow } from './WatchlistRow'"],
  example: figma.code`<WatchlistRow
  entry={entry}
  addedByName={profileName(entry.profileId)}
  onOpenMovie={onOpenMovie}
  onMarkWatched={onMarkWatched}
  onRemove={onRemove}
  pending={pending}${streamingProp}
  plex={plexFilms.get(entry.movie.tmdbId)}
/>`,
  metadata: { nestable: true },
}
