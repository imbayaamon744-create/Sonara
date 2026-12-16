import { Global, Module, type DynamicModule } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { featureFlags, parseEnv, resolveSecrets, type Env, type Secrets } from './env.js';

export const ENV = Symbol('ENV');
export const FEATURES = Symbol('FEATURES');
export const SECRETS = Symbol('SECRETS');

@Global()
@Module({})
export class ConfigModule {
  /** Pass `secrets` so code outside DI (e.g. the cookie plugin) shares the same values. */
  static forRoot(env: Env = parseEnv(), secrets: Secrets = randomSecrets(env)): DynamicModule {
    return {
      module: ConfigModule,
      providers: [
        { provide: ENV, useValue: env },
        { provide: FEATURES, useValue: featureFlags(env) },
        { provide: SECRETS, useValue: secrets },
      ],
      exports: [ENV, FEATURES, SECRETS],
    };
  }
}

/** Uses configured secrets; generates ephemeral ones for anything missing (dev/test only). */
export function randomSecrets(env: Env): Secrets {
  return resolveSecrets(env, (n) => randomBytes(n).toString('base64url'));
}
