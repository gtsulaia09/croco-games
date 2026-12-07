import { useState } from "react";
import { useNavigate } from "react-router";
import { AlertTriangle, LogIn, RotateCw } from "lucide-react";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { ErrorText } from "./ui";

/**
 * Shown instead of a page when this browser has a sign-in but the account cannot be used: the
 * server refused it (suspended) or could not load it (error). It always offers a way back to the
 * login screen, so a broken saved sign-in can never leave the visitor without one.
 */
export function SessionProblem() {
  const t = useT();
  const navigate = useNavigate();
  const { status, loadError, refresh, signOut } = useSession();
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<void>, then?: () => void) {
    setBusy(true);
    try {
      await fn();
      then?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-6 sm:p-8 max-w-md mx-auto grid gap-4 text-center fade-in">
      <AlertTriangle size={28} className="text-warning mx-auto" aria-hidden="true" />
      <h1 className="text-lg font-bold text-text">{status === "suspended" ? t("errors.account_suspended") : t("session.loadFailed")}</h1>
      {status === "error" && <ErrorText error={loadError} />}
      <div className="flex flex-wrap justify-center gap-2.5">
        {status === "error" && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => void act(refresh)}>
            <RotateCw size={15} aria-hidden="true" /> {t("common.retry")}
          </button>
        )}
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void act(signOut, () => navigate("/login", { replace: true }))}>
          <LogIn size={15} aria-hidden="true" /> {t("session.signInAgain")}
        </button>
      </div>
    </div>
  );
}
