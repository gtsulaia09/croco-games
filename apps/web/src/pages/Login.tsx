import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { Lock, Mail, UserRound } from "lucide-react";
import { useSession } from "../store/session";
import { backendConfigured, config } from "../lib/config";
import { registerWithEmail, requestPasswordReset, signInAsGuest, signInWithEmail, signInWithProvider } from "../lib/firebase";
import { get } from "../lib/api";
import { useT } from "../i18n";
import { BrandMark } from "../components/GameArt";
import { HeroArt } from "../components/lobby/LobbyArt";

export default function Login() {
  const t = useT();
  const status = useSession((s) => s.status);
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guestAccess, setGuestAccess] = useState(false);

  useEffect(() => {
    if (!backendConfigured) return;
    let live = true;
    get<{ guestAccess?: boolean }>("/api/config/public")
      .then((r) => live && setGuestAccess(r.guestAccess !== false))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!backendConfigured) return <Navigate to="/practice" replace />;
  if (status === "ready" || status === "needsProfile" || status === "needsVerification") return <Navigate to="/" replace />;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      // Generic messages only: never reveal whether an account exists.
      setError(code.includes("popup") ? t("auth.popupBlocked") : t("auth.genericError"));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (mode === "reset") {
      await run(async () => {
        await requestPasswordReset(email);
        setMessage(t("auth.resetSent"));
      });
      return;
    }
    if (mode === "register" && password.length < 10) {
      setError(t("auth.weakPassword"));
      return;
    }
    await run(() => (mode === "login" ? signInWithEmail(email, password) : registerWithEmail(email, password)));
  }

  return (
    <div className="entrance-grid fade-in">
      <div className="entrance-poster">
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-4">
            <BrandMark size={36} />
            <p className="auth-brand">
              Croco <span>Games</span>
            </p>
          </div>
          <h1 className="auth-title type-display">{t("auth.title")}</h1>
          <p className="text-[15px] text-text-2 mt-3 leading-relaxed max-w-sm">{t("auth.subtitle")}</p>
        </div>
        <div className="entrance-poster-art">
          <HeroArt className="w-full h-full" />
        </div>
      </div>

      <div className="entrance-form">
        <div className="grid grid-cols-1 gap-2.5">
          <button className="btn-secondary btn-lg w-full" disabled={busy} onClick={() => void run(() => signInWithProvider("google"))}>
            {t("auth.google")}
          </button>
          {config.facebookLogin && (
            <button className="btn-secondary btn-lg w-full" disabled={busy} onClick={() => void run(() => signInWithProvider("facebook"))}>
              {t("auth.facebook")}
            </button>
          )}
          {guestAccess && (
            <>
              <button className="btn-ghost btn-lg w-full border border-line-strong" disabled={busy} onClick={() => void run(signInAsGuest)}>
                <UserRound size={16} aria-hidden="true" /> {t("auth.guest")}
              </button>
              <p className="text-xs text-muted leading-snug">{t("auth.guestHint")}</p>
            </>
          )}
        </div>

        <p className="divider-or">{t("auth.or")}</p>

        <div className="rule-tabs mb-4" role="group" aria-label={t("auth.title")}>
          <button
            type="button"
            aria-pressed={mode === "login"}
            data-active={mode === "login" ? "true" : undefined}
            className="rule-tab flex-1 justify-center"
            onClick={() => {
              setMode("login");
              setError(null);
              setMessage(null);
            }}
          >
            {t("auth.login")}
          </button>
          <button
            type="button"
            aria-pressed={mode === "register"}
            data-active={mode === "register" ? "true" : undefined}
            className="rule-tab flex-1 justify-center"
            onClick={() => {
              setMode("register");
              setError(null);
              setMessage(null);
            }}
          >
            {t("auth.register")}
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)} className="grid grid-cols-1 gap-3.5" noValidate>
          <div>
            <label className="label" htmlFor="email">
              {t("auth.email")}
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true" />
              <input id="email" className="input pl-10" type="email" autoComplete="email" required maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          {mode !== "reset" && (
            <div>
              <label className="label" htmlFor="password">
                {t("auth.password")}
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true" />
                <input
                  id="password"
                  className="input pl-10"
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  required
                  minLength={mode === "register" ? 10 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="form-alert">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="form-note">
              {message}
            </p>
          )}
          <button className="btn-primary btn-lg w-full" disabled={busy || !email}>
            {mode === "login" ? t("auth.login") : mode === "register" ? t("auth.register") : t("common.send")}
          </button>
        </form>

        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 mt-5 pt-3 border-t border-line text-sm font-semibold">
          <button type="button" className="text-text hover:underline underline-offset-4 text-left py-2.5" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? `${t("auth.noAccount")} ${t("auth.register")}` : `${t("auth.haveAccount")} ${t("auth.login")}`}
          </button>
          {mode === "login" && (
            <button type="button" className="text-text-2 hover:text-text hover:underline underline-offset-4 py-2.5" onClick={() => setMode("reset")}>
              {t("auth.forgot")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
