import { useEffect, useState } from "react";

// Pass a stable loader (useCallback). A new query must never display the
// previous query's count, empty state or error, even before its effect runs.
export function useCatalogRequest<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    attempt: number;
    data?: T;
    failed: boolean;
  }>();

  useEffect(() => {
    let active = true;
    load().then(
      (data) => { if (active) setResult({ load, attempt, data, failed: false }); },
      () => { if (active) setResult({ load, attempt, failed: true }); },
    );
    return () => { active = false; };
  }, [load, attempt]);

  const current = result?.load === load && result.attempt === attempt ? result : undefined;
  return {
    data: current?.data,
    loading: !current,
    failed: current?.failed ?? false,
    retry: () => setAttempt((n) => n + 1),
  };
}
