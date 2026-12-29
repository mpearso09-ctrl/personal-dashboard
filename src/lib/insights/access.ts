import { INSIGHTS_OWNER_ID } from './constants.ts';

export function isInsightsOwner(userId: string | null | undefined): boolean {
  return userId === INSIGHTS_OWNER_ID;
}

export function insightsAccessDecision(userId: string | null | undefined): {
  allowed: boolean;
  reason: 'ok' | 'signed_out' | 'not_owner';
} {
  if (!userId) return { allowed: false, reason: 'signed_out' };
  if (!isInsightsOwner(userId)) return { allowed: false, reason: 'not_owner' };
  return { allowed: true, reason: 'ok' };
}
