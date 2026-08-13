/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_APP_ENV: string;
  readonly VITE_DESKTOP_SYNC_ENABLED?: string;
  readonly VITE_PRO_PRICE_LABEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
