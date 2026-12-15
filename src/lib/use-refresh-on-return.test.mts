import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RETURN_REFRESH_THROTTLE_MS,
  VISIBLE_DAY_CHECK_MS,
  decideRefresh,
  subscribeRefreshOnReturn,
  type RefreshClock,
  type RefreshHost,
} from './refresh-on-return.ts';

const DAY = '2026-12-14';
const NEXT_DAY = '2026-12-15';

function clock(lastRefreshAt: number, loadedDay = DAY): RefreshClock {
  return { lastRefreshAt, loadedDay };
}

test('return and day-check windows stay at 30s and 60s', () => {
  assert.equal(RETURN_REFRESH_THROTTLE_MS, 30_000);
  assert.equal(VISIBLE_DAY_CHECK_MS, 60_000);
});

test('a same-day return inside the throttle does not refresh again', () => {
  const start = clock(1_000);
  const inside = decideRefresh(start, 1_000 + RETURN_REFRESH_THROTTLE_MS - 1, DAY, 'return');
  assert.equal(inside.refresh, false);
  assert.equal(inside.clock, start);

  const edge = decideRefresh(start, 1_000 + RETURN_REFRESH_THROTTLE_MS, DAY, 'return');
  assert.equal(edge.refresh, true);
  assert.deepEqual(edge.clock, { lastRefreshAt: 1_000 + RETURN_REFRESH_THROTTLE_MS, loadedDay: DAY });
});

test('a return refreshes once the throttle window has passed', () => {
  const decision = decideRefresh(clock(5_000), 5_000 + RETURN_REFRESH_THROTTLE_MS + 1, DAY, 'return');
  assert.equal(decision.refresh, true);
  assert.equal(decision.clock.loadedDay, DAY);
});

test('a Halifax day change refreshes even inside the return throttle', () => {
  const decision = decideRefresh(clock(1_000), 1_001, NEXT_DAY, 'return');
  assert.equal(decision.refresh, true);
  assert.deepEqual(decision.clock, { lastRefreshAt: 1_001, loadedDay: NEXT_DAY });
});

test('the visible day tick refreshes only when the Halifax day changed', () => {
  const same = decideRefresh(clock(1_000), 1_000 + VISIBLE_DAY_CHECK_MS, DAY, 'day');
  assert.equal(same.refresh, false);
  assert.equal(same.clock.loadedDay, DAY);

  const changed = decideRefresh(clock(1_000), 1_500, NEXT_DAY, 'day');
  assert.equal(changed.refresh, true);
  assert.deepEqual(changed.clock, { lastRefreshAt: 1_500, loadedDay: NEXT_DAY });

  const again = decideRefresh(changed.clock, 1_600, NEXT_DAY, 'day');
  assert.equal(again.refresh, false);
});

type FakeHost = RefreshHost & {
  setVisibility(next: 'visible' | 'hidden'): void;
  focus(): void;
  pageShow(): void;
  tick(): void;
  armed: boolean;
  intervalMs: number;
};

function fakeHost(initial: 'visible' | 'hidden' = 'visible'): FakeHost {
  let visibility: 'visible' | 'hidden' = initial;
  const listeners = new Map<string, Set<() => void>>();
  let interval: (() => void) | undefined;
  let intervalMs = 0;

  const add = (type: string, listener: () => void) => {
    const set = listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    listeners.set(type, set);
  };
  const remove = (type: string, listener: () => void) => {
    listeners.get(type)?.delete(listener);
  };
  const emit = (type: string) => {
    listeners.get(type)?.forEach((listener) => listener());
  };

  const host: FakeHost = {
    document: {
      get visibilityState() {
        return visibility;
      },
      addEventListener: add,
      removeEventListener: remove,
    },
    window: {
      addEventListener: add,
      removeEventListener: remove,
      setInterval(handler, timeout) {
        interval = handler;
        intervalMs = timeout;
        return 1;
      },
      clearInterval() {
        interval = undefined;
      },
    },
    setVisibility(next) {
      visibility = next;
      emit('visibilitychange');
    },
    focus() {
      emit('focus');
    },
    pageShow() {
      emit('pageshow');
    },
    tick() {
      interval?.();
    },
    get armed() {
      return interval != null;
    },
    get intervalMs() {
      return intervalMs;
    },
  };
  return host;
}

test('subscribe does not refresh immediately, and same-day returns collapse inside 30s', () => {
  const host = fakeHost();
  let now = 10_000;
  const today = DAY;
  let refreshes = 0;
  const stop = subscribeRefreshOnReturn(host, () => { refreshes += 1; }, () => now, () => today);

  assert.equal(refreshes, 0);
  assert.equal(host.armed, true);
  assert.equal(host.intervalMs, VISIBLE_DAY_CHECK_MS);

  host.focus();
  host.pageShow();
  host.setVisibility('hidden');
  host.setVisibility('visible');
  assert.equal(refreshes, 0);

  now += RETURN_REFRESH_THROTTLE_MS;
  host.focus();
  host.pageShow();
  assert.equal(refreshes, 1);

  stop();
  host.focus();
  host.tick();
  assert.equal(refreshes, 1);
  assert.equal(host.armed, false);
});

test('a day change on return or on the visible interval refreshes once', () => {
  const host = fakeHost();
  let now = 20_000;
  let today = DAY;
  let refreshes = 0;
  subscribeRefreshOnReturn(host, () => { refreshes += 1; }, () => now, () => today);

  host.tick();
  assert.equal(refreshes, 0);

  today = NEXT_DAY;
  now += 1_000;
  host.focus();
  host.setVisibility('hidden');
  host.setVisibility('visible');
  assert.equal(refreshes, 1);

  host.tick();
  assert.equal(refreshes, 1);

  today = '2026-12-16';
  host.tick();
  assert.equal(refreshes, 2);
});

test('the day interval runs only while the page is visible', () => {
  const host = fakeHost('hidden');
  const now = 0;
  let today = DAY;
  let refreshes = 0;
  subscribeRefreshOnReturn(host, () => { refreshes += 1; }, () => now, () => today);

  assert.equal(host.armed, false);
  host.tick();
  host.focus();
  assert.equal(refreshes, 0);
  assert.equal(host.armed, false);

  host.setVisibility('visible');
  assert.equal(host.armed, true);
  assert.equal(refreshes, 0);

  host.setVisibility('hidden');
  today = NEXT_DAY;
  host.tick();
  assert.equal(refreshes, 0);
  assert.equal(host.armed, false);

  host.setVisibility('visible');
  assert.equal(refreshes, 1);
  assert.equal(host.armed, true);
});

test('pageshow from a hidden page waits until it is visible', () => {
  const host = fakeHost('hidden');
  let now = 50_000;
  let refreshes = 0;
  subscribeRefreshOnReturn(host, () => { refreshes += 1; }, () => now, () => DAY);

  host.pageShow();
  assert.equal(refreshes, 0);
  assert.equal(host.armed, false);

  now += RETURN_REFRESH_THROTTLE_MS;
  host.setVisibility('visible');
  assert.equal(refreshes, 1);
  assert.equal(host.armed, true);
});
