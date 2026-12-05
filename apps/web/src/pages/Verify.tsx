import { useState } from "react";
import { Navigate } from "react-router";
import { MailCheck } from "lucide-react";
import { reloadUser, resendVerification } from "../lib/firebase";
import { useSession } from "../store/session";
import { useT } from "../i18n";
import { BrandMark } from "../components/GameArt";

export default function Verify() {
  const t = useT();
  const { status, email, refresh, signOut } = useSession();
  const [note, setNote] = useState<string | null>(null);
  if (status !== "needsVerification") return <Navigate to="/" replace />;
  return (
    <div className="auth-stage border-t-2 border-t-primary fade-in">
      <div className="auth-stage-head">
        <div className="flex items-center gap-3">
          <BrandMark size={36} />
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-primary">{t("lobby.eyebrow")}</p>
            <h1 className="text-lg font-bold text-text tracking-tight flex items-center gap-2 mt-0.5">
              <MailCheck size={18} className="text-primary shrink-0" /> {t("auth.verifyTitle")}
            </h1>
          </div>
        </div>
      </div>
      <div className="auth-stage-body grid gap-4">
        <p className="text-sm text-text-2 leading-relaxed break-words [overflow-wrap:anywhere]">{t("auth.verifyBody", { email: email ?? "" })}</p>
        {note && (
          <p className="text-sm text-primary bg-primary/10 border border-primary/35 border-l-3 border-l-primary rounded-[4px] px-3 py-2" role="status">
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
