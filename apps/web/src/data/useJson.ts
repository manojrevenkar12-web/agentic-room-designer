import { useCallback, useEffect, useState } from "react";

export type Load<T> = { status: "loading" } | { status: "error"; message: string; retry: () => void } | { status: "empty" } | { status: "ready"; data: T };

/** Fetch a generated JSON file. A 404 means the report has not been generated yet, which is "empty", not an error. */
export function useJson<T>(path: string): Load<T> {
  const [state, setState] = useState<Load<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    fetch(`${import.meta.env.BASE_URL}${path}`)
      .then(async (res) => {
        if (res.status === 404) return live && setState({ status: "empty" });
        if (!res.ok) throw new Error(`${path} answered ${res.status}`);
        const data = (await res.json()) as T;
        if (live) setState({ status: "ready", data });
      })
      .catch((e: unknown) => {
        if (live) setState({ status: "error", message: e instanceof Error ? e.message : String(e), retry });
      });
    return () => {
      live = false;
    };
  }, [path, attempt, retry]);

  return state;
}
