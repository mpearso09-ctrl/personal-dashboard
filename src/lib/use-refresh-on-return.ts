'use client';

import { useEffect, useRef } from 'react';
import { halifaxToday } from '@/lib/budget';
import { subscribeRefreshOnReturn, type RefreshHost } from '@/lib/refresh-on-return';

/** Quietly rerun a screen's load when the page returns or the Halifax day changes. */
export function useRefreshOnReturn(onRefresh: () => void): void {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const host: RefreshHost = {
      document,
      window,
    };
    return subscribeRefreshOnReturn(
      host,
      () => onRefreshRef.current(),
      () => Date.now(),
      () => halifaxToday(),
    );
  }, []);
}
