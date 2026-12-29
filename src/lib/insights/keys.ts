import { createHash, randomBytes } from 'node:crypto';
import { INTAKE_KEY_PREFIX } from './constants.ts';

export function hashIntakeKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function newIntakeKey(): string {
  return `${INTAKE_KEY_PREFIX}${randomBytes(24).toString('base64url')}`;
}

export function intakeKeyPrefix(key: string): string {
  return key.slice(0, 12);
}

export function readBearerKey(header: string | null): string {
  const auth = header ?? '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

export function looksLikeIntakeKey(key: string): boolean {
  return key.startsWith(INTAKE_KEY_PREFIX) && key.length >= 20 && !key.startsWith('pdk_');
}
