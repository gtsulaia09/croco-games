import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Permission, StaffAccessDto } from "@corpo/shared/client";
import { get } from "../../lib/api";

/** Runs an admin request; pass a function (not a promise) when the action may need a fresh authenticator code. */
export type Guard = <T>(task: Promise<T> | (() => Promise<T>)) => Promise<T>;

/** Loads an admin GET endpoint; an empty path loads nothing (section hidden by permissions). */
export function useLoad<T>(guard: Guard, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(() => {
    setError(null);
    if (!path) return;
    guard(get<T>(path)).then(setData).catch(setError);
  }, [guard, path]);
  useEffect(reload, [reload]);
  return { data, error, reload, setError };
}

/**
 * The signed-in staff member's effective permissions (GET /api/admin/me/access). The panel uses
 * them only to decide what to show; the server checks every request itself.
 */
export interface StaffView {
  access: StaffAccessDto;
  config: { twoPersonApproval: boolean; elevatedModeMinutes: number };
  stepUpIssuedAt: number | null;
  can(p: Permission, game?: string | null): boolean;
  hasAny(p: Permission): boolean;
  reload(): void;
}

export function makeStaffView(data: { access: StaffAccessDto; config: StaffView["config"]; stepUpIssuedAt: number | null }, reload: () => void): StaffView {
  const byKey = new Map(data.access.permissions.map((p) => [p.key, p]));
  return {
    ...data,
    can(p, game) {
      const e = byKey.get(p);
      if (!e) return false;
      return e.games === null || (typeof game === "string" && e.games.includes(game));
    },
    hasAny(p) {
      const e = byKey.get(p);
      return Boolean(e && (e.games === null || e.games.length > 0));
    },
    reload,
  };
}

export const StaffContext = createContext<StaffView | null>(null);

export function useStaff(): StaffView {
  const v = useContext(StaffContext);
  if (!v) throw new Error("useStaff outside the admin panel");
  return v;
}
