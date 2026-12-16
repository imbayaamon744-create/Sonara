/** Typed, validated access to Vite env vars. */
const apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

export const env = {
  apiUrl: apiUrl.replace(/\/+$/, ''),
  wsUrl: (import.meta.env.VITE_WS_URL ?? apiUrl).replace(/\/+$/, ''),
  appUrl: import.meta.env.VITE_APP_URL ?? 'http://localhost:5173',
} as const;
