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
    <div className="auth-stage fade-in">
      <div className="auth-stage-head">
        <div className="inline-flex justify-center mb-2">
          <BrandMark size={42} />
        </div>
        <span className="size-12 rounded-2xl bg-primary/14 border border-primary/35 text-primary inline-flex items-center justify-center mb-3">
          <MailCheck size={24} />
        </span>
        <h1 className="text-xl font-bold text-white tracking-tight">{t("auth.verifyTitle")}</h1>
        <p className="lobby-eyebrow mt-3 mb-0 justify-center mx-auto">{t("lobby.eyebrow")}</p>
      </div>
      <div className="auth-stage-body grid gap-4">
        <p className="text-sm text-text-2 leading-relaxed break-words [overflow-wrap:anywhere]">{t("auth.verifyBody", { email: email ?? "" })}</p>
        {note && (
          <p className="text-sm text-primary bg-primary/10 border border-primary/30 rounded-xl px-3 py-2" role="status">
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
