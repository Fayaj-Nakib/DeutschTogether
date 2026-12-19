"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Loads async data (typically a Supabase query helper that now throws on a
 * real database error instead of silently returning an empty array/null --
 * see docs/BETA_READINESS_REPORT.md) and exposes { data, error, reload }.
 *
 * `data` stays `undefined` while loading, so existing `=== undefined`
 * skeleton checks keep working unchanged; `error` is set only when the
 * loader actually threw, so a genuinely empty result never gets mistaken
 * for a failure (and vice versa).
 *
 * `deps` works like a `useEffect` dependency array: pass the values the
 * loader closes over (e.g. `[user?.id]`), not the loader function itself.
 *
 * Also returns `setData` for callers that need an optimistic local update
 * after a write (e.g. removing a card from a review queue immediately,
 * without waiting on a full refetch) rather than always reloading.
 */
export function useAsyncData(loader, deps) {
  const [data, setData] = useState(undefined);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let active = true;
    (async () => {
      setError(null);
      try {
        const result = await loader();
        if (active) setData(result);
      } catch (err) {
        if (active) setError(err?.message || "Something went wrong. Please try again.");
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  return { data, error, reload, setData };
}
