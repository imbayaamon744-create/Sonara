import { Global, Module, type DynamicModule } from '@nestjs/common';
import { featureFlags, parseEnv, type Env } from './env.js';

export const ENV = Symbol('ENV');
export const FEATURES = Symbol('FEATURES');

@Global()
@Module({})
export class ConfigModule {
  static forRoot(env: Env = parseEnv()): DynamicModule {
    return {
      module: ConfigModule,
      providers: [
        { provide: ENV, useValue: env },
        { provide: FEATURES, useValue: featureFlags(env) },
      ],
      exports: [ENV, FEATURES],
    };
  }
}
