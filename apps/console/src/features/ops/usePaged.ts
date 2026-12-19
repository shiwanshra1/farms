'use client';

import * as React from 'react';
import type { Cursor, Page } from './api';

/** A board that loads one page at a time and appends "Load more" pages. */
export function usePaged<T extends { id: string }>(load: ((after: Cursor) => Promise<Page<T>>) | null) {
  const [items, setItems] = React.useState<T[]>([]);
  const [next, setNext] = React.useState<Cursor>(null);
  const [isDemo, setIsDemo] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);

  const fetchPage = React.useCallback(
    async (after: Cursor) => {
      if (!load) return;
      setLoading(true);
      setError(false);
      try {
        const page = await load(after);
        setItems((prev) => (after ? [...prev, ...page.items.filter((x) => !prev.some((p) => p.id === x.id))] : page.items));
        setNext(page.next);
        setIsDemo(page.isDemo);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [load],
  );

  React.useEffect(() => {
    void fetchPage(null);
  }, [fetchPage]);

  const patch = React.useCallback((id: string, p: Partial<T>) => setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...p } : x))), []);
  return { items, next, isDemo, loading, error, reload: () => fetchPage(null), more: () => fetchPage(next), patch };
}
