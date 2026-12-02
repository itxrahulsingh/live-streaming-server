// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
"use client";

import { useEffect, useRef, useState, useCallback } from "react";

export function useLive<T>(
  fetcher: () => Promise<T>,
  intervalMs = 15_000,
) {
  const [data, setData]       = useState<T | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt]   = useState<Date | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const run = useCallback(async () => {
    setError(null);
    try {
      const result = await fetcher();
      setData(result);
      setLastAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [fetcher]);

  useEffect(() => {
    void run();
    timerRef.current = setInterval(() => { void run(); }, intervalMs);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [run, intervalMs]);

  return { data, error, loading, lastAt, refresh: run };
}
