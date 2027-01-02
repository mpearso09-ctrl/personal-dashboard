/** Soft-removed training sessions stay in the table and are left out of every read. */

export function isRemovedSession(row: { removed_at?: unknown } | null | undefined): boolean {
  return row != null && row.removed_at != null && row.removed_at !== '';
}

export function keepActiveSessions<T extends { removed_at?: unknown }>(rows: T[] | null | undefined): T[] {
  return (rows ?? []).filter((row) => !isRemovedSession(row));
}

export function trainingSoftRemovePatch(reason: string, at = new Date().toISOString()) {
  const trimmed = reason.trim().replace(/\s+/g, ' ').slice(0, 240);
  return {
    removed_at: at,
    removed_reason: trimmed || null,
  };
}
