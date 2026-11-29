import { useCallback, useEffect, useState } from "react";
import { get } from "../../lib/api";

/** Runs an admin request; pass a function (not a promise) when the action may need a fresh authenticator code. */
export type Guard = <T>(task: Promise<T> | (() => Promise<T>)) => Promise<T>;

export function useLoad<T>(guard: Guard, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    setError(null);
    guard(get<T>(path)).then(setData).catch(setError);
  }, [guard, path]);
  useEffect(reload, [reload]);
  return { data, error, reload, setError };
}
