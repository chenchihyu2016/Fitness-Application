/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Google OAuth client ID (Web application). Leave empty to run in demo mode. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_GOOGLE_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
