/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

/** The deployed commit (Vercel's VERCEL_GIT_COMMIT_SHA), or "dev" locally. */
declare const __APP_VERSION__: string
