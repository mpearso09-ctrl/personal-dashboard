/** Ignore return events that arrive within this window of the last refresh. A Halifax day change still refreshes. */
export const RETURN_REFRESH_THROTTLE_MS = 30_000;

/** How often a visible page checks whether the Halifax day has changed. */
export const VISIBLE_DAY_CHECK_MS = 60_000;

export type RefreshClock = {
  /** Epoch ms of the last refresh this clock allowed. */
  lastRefreshAt: number;
  /** Halifax YYYY-MM-DD recorded for that refresh. */
  loadedDay: string;
};

export type RefreshTrigger = 'return' | 'day';

/**
 * Whether a return (visibility, focus, pageshow) or a visible day tick should refresh.
 * Same-day returns inside the throttle window are skipped. A day tick refreshes only
 * when `today` differs from the day stored at the last refresh.
 */
export function decideRefresh(
  clock: RefreshClock,
  now: number,
  today: string,
  trigger: RefreshTrigger,
): { refresh: boolean; clock: RefreshClock } {
  const dayChanged = today !== clock.loadedDay;
  const throttled = now - clock.lastRefreshAt < RETURN_REFRESH_THROTTLE_MS;
  if (!dayChanged && (trigger === 'day' || throttled)) {
    return { refresh: false, clock };
  }
  return { refresh: true, clock: { lastRefreshAt: now, loadedDay: today } };
}

export type RefreshHost = {
  document: {
    visibilityState: string;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  window: {
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
    setInterval(handler: () => void, timeout: number): unknown;
    clearInterval(id: unknown): void;
  };
};

/**
 * Subscribe to return events and a visible-only Halifax day check.
 * Does not refresh on subscribe; the screen's own mount effect is the first load.
 * `pageshow` covers bfcache restores, which keep this subscription alive.
 */
export function subscribeRefreshOnReturn(
  host: RefreshHost,
  onRefresh: () => void,
  now: () => number,
  today: () => string,
): () => void {
  let clock: RefreshClock = { lastRefreshAt: now(), loadedDay: today() };
  let intervalId: unknown;

  const consider = (trigger: RefreshTrigger) => {
    const decision = decideRefresh(clock, now(), today(), trigger);
    clock = decision.clock;
    if (decision.refresh) onRefresh();
  };

  const disarm = () => {
    if (intervalId == null) return;
    host.window.clearInterval(intervalId);
    intervalId = undefined;
  };

  const arm = () => {
    if (intervalId != null) return;
    intervalId = host.window.setInterval(() => {
      if (host.document.visibilityState !== 'visible') return;
      consider('day');
    }, VISIBLE_DAY_CHECK_MS);
  };

  const onReturn = () => {
    if (host.document.visibilityState === 'hidden') {
      disarm();
      return;
    }
    consider('return');
    arm();
  };

  const onVisibility = () => {
    if (host.document.visibilityState === 'visible') onReturn();
    else disarm();
  };

  // Drop a paused timer before re-arming. bfcache can restore the page without resuming it.
  const onPageShow = () => {
    disarm();
    onReturn();
  };

  host.document.addEventListener('visibilitychange', onVisibility);
  host.window.addEventListener('focus', onReturn);
  host.window.addEventListener('pageshow', onPageShow);
  if (host.document.visibilityState === 'visible') arm();

  return () => {
    host.document.removeEventListener('visibilitychange', onVisibility);
    host.window.removeEventListener('focus', onReturn);
    host.window.removeEventListener('pageshow', onPageShow);
    disarm();
  };
}
