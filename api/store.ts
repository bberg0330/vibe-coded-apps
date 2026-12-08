import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';
import { requireSession, sessionConfig } from './_lib/session.js';
import { applyOp, SeedRejectedError } from '../src/data/storeReducer.js';
import type { Store, StoreOp } from '../src/types';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase credentials');
}

const supabase = createClient(supabaseUrl, supabaseKey);

/** Read-apply-write retries before giving up on a contended store. */
const MAX_WRITE_ATTEMPTS = 5;

type StoreRow = {
  revision: number;
  version: number;
  history: Store['history'] | null;
  enabled_services: Store['enabledServices'] | null;
  now_watching: Store['nowWatching'] | null;
  watchlist: Store['watchlist'] | null;
};

function toStore(row: StoreRow): Store {
  return {
    revision: row.revision,
    version: row.version,
    history: row.history || [],
    enabledServices: row.enabled_services || [],
    nowWatching: row.now_watching || [],
    watchlist: row.watchlist || [],
  };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  res.setHeader('Content-Type', 'application/json');

  // Every read and write needs an unlocked household session.
  const session = requireSession(req.headers, sessionConfig());
  if (!session.ok) return res.status(session.status).json(session.body);

  try {
    if (req.method === 'GET') {
      const { data: rows, error } = await supabase
        .from('movie_night_store')
        .select('revision, version, history, enabled_services, now_watching, watchlist')
        .order('id', { ascending: true })
        .limit(1);

      if (error) throw error;
      const data = rows?.[0];
      if (!data) throw new Error('No store data found');

      return res.status(200).json(toStore(data));
    }

    if (req.method === 'POST') {
      const op: StoreOp = req.body;

      // Optimistic concurrency: read, apply, then write back only if the
      // row's revision is still the one we read. A 0-row update means another
      // op landed in between, so re-read and re-apply on top of it.
      for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
        const { data: current, error: fetchError } = await supabase
          .from('movie_night_store')
          .select('id, revision, version, history, enabled_services, now_watching, watchlist')
          .order('id', { ascending: true })
          .limit(1)
          .single();

        if (fetchError) throw fetchError;
        if (!current) throw new Error('No store data found');

        let nextStore: Store;
        try {
          nextStore = applyOp(toStore(current), op);
        } catch (err) {
          // Seeding a store that already has history would overwrite shared data.
          if (err instanceof SeedRejectedError) {
            return res.status(409).json({ error: 'Store already has history' });
          }
          throw err;
        }

        const { data: updated, error: updateError } = await supabase
          .from('movie_night_store')
          .update({
            history: nextStore.history,
            enabled_services: nextStore.enabledServices,
            now_watching: nextStore.nowWatching,
            watchlist: nextStore.watchlist,
          })
          .eq('id', current.id)
          .eq('revision', current.revision)
          .select('revision, version, history, enabled_services, now_watching, watchlist')
          .maybeSingle();

        if (updateError) throw updateError;
        if (updated) return res.status(200).json(toStore(updated));
      }

      console.error(`api/store: ${op.type} lost the write race ${MAX_WRITE_ATTEMPTS} times`);
      return res.status(503).json({ error: 'Store is busy, try again' });
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('api/store: operation failed', err);
    res.status(400).json({ error: 'Store operation failed' });
  }
}
