export type Brand<T, B extends string> = T & { readonly __brand: B };

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'down';
  version: string;
  uptimeSeconds: number;
  checks: Record<string, 'up' | 'down' | 'disabled'>;
}
export * from './catalog.js';
export * from './library.js';
export * from './social.js';
export * from './podcast.js';
export * from './admin.js';
export * from './wrapped.js';
