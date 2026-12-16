export type Brand<T, B extends string> = T & { readonly __brand: B };

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'down';
  version: string;
  uptimeSeconds: number;
  checks: Record<string, 'up' | 'down' | 'disabled'>;
}
