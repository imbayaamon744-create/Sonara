import { Injectable } from '@nestjs/common';
import { hash, verify, type Algorithm } from '@node-rs/argon2';

/** OWASP-recommended argon2id parameters (m = 19 MiB, t = 2, p = 1). */
// `Algorithm` is an ambient const enum (unusable under isolatedModules); 2 === Argon2id.
const ARGON2ID = 2 as Algorithm;
const PARAMS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | null = null;

  hash(password: string): Promise<string> {
    return hash(password, PARAMS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  /**
   * Runs a full verification against a throwaway hash so "unknown email" takes as long as
   * "wrong password" — prevents account enumeration by timing.
   */
  async burnTime(password: string): Promise<void> {
    this.dummyHash ??= hash('sonara-timing-equaliser', PARAMS);
    await this.verify(await this.dummyHash, password);
  }

  /** True when a stored hash uses weaker parameters than the current ones. */
  needsRehash(passwordHash: string): boolean {
    return !passwordHash.startsWith(
      `$argon2id$v=19$m=${PARAMS.memoryCost},t=${PARAMS.timeCost},p=${PARAMS.parallelism}$`,
    );
  }
}
