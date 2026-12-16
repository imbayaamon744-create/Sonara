import { z } from 'zod';

/**
 * Every shared schema imports `z` from here, so this runs before any schema is created.
 * In browsers, zod's JIT probe (`new Function`) would trip Sonara's strict CSP
 * (no 'unsafe-eval'), so it's switched off there; Node keeps the faster compiled validators.
 */
if (typeof (globalThis as { document?: unknown }).document !== 'undefined')
  z.config({ jitless: true });

export { z };
