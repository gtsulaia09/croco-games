import { useState } from "react";
import { Navigate } from "react-router";
import { MailCheck } from "lucide-react";
import { reloadUser, resendVerification } from "../lib/firebase";
import { useSession } from "../store/session";
import { useT } from "../i18n";

export default function Verify() {
  const t = useT();
  const { status, email, refresh, signOut } = useSession();
  const [note, setNote] = useState<string | null>(null);
  if (status !== "needsVerification") return <Navigate to="/" replace />;
  return (
    <div className="auth-stage fade-in">
      <div className="auth-stage-head">
        <div className="flex items-center gap-3">
          <h1 className="auth-stage-title type-display min-w-0 flex items-center gap-2.5">
            <MailCheck size={22} className="text-primary shrink-0" aria-hidden="true" /> {t("auth.verifyTitle")}
          </h1>
        </div>
      </div>
      <div className="auth-stage-body grid gap-4">
        <p className="text-sm text-text-2 leading-relaxed break-words [overflow-wrap:anywhere]">{t("auth.verifyBody", { email: email ?? "" })}</p>
        {note && (
          <p className="form-note" role="status">
            {note}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary flex-1 basis-full sm:basis-auto"
            onClick={async () => {
              const user = await reloadUser();
              if (user?.emailVerified) await refresh();
            }}
          >
            {t("auth.iVerified")}
          </button>
          <button
            className="btn-secondary"
            onClick={async () => {
              await resendVerification().catch(() => undefined);
              setNote(t("auth.resent"));
            }}
          >
            {t("auth.resend")}
          </button>
          <button className="btn-ghost" onClick={() => void signOut()}>
            {t("nav.logout")}
          </button>
        </div>
      </div>
    </div>
  );
}
