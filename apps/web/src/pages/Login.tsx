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
            <BrandMark size={38} />
            <p className="auth-brand">
              Croco <span>Games</span>
            </p>
          </div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-primary mb-2">{t("lobby.eyebrow")}</p>
          <h1 className="text-xl sm:text-2xl font-bold text-text leading-snug">{t("auth.title")}</h1>
          <p className="text-sm text-text-2 mt-2 leading-relaxed max-w-sm">{t("auth.subtitle")}</p>
        </div>
        <div className="entrance-poster-art">
          <HeroArt className="w-full h-full" />
        </div>
      </div>

      <div className="entrance-form">
        <div className="grid grid-cols-1 gap-2.5">
          <button className="btn-secondary h-10.5 w-full" disabled={busy} onClick={() => void run(() => signInWithProvider("google"))}>
            {t("auth.google")}
          </button>
          {config.facebookLogin && (
            <button className="btn-secondary h-10.5 w-full" disabled={busy} onClick={() => void run(() => signInWithProvider("facebook"))}>
              {t("auth.facebook")}
            </button>
          )}
          {guestAccess && (
            <>
              <button className="btn-ghost h-10.5 w-full border border-line-strong" disabled={busy} onClick={() => void run(signInAsGuest)}>
                <UserRound size={15} /> {t("auth.guest")}
              </button>
              <p className="text-[11px] text-muted leading-snug">{t("auth.guestHint")}</p>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 my-4 font-mono text-[11px] text-muted uppercase tracking-wider font-bold">
          <span className="h-px bg-line flex-1" /> {t("auth.or")} <span className="h-px bg-line flex-1" />
        </div>

        <div className="rule-tabs mb-4" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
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
            role="tab"
            aria-selected={mode === "register"}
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
              <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input id="email" className="input pl-10" type="email" autoComplete="email" required maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          {mode !== "reset" && (
            <div>
              <label className="label" htmlFor="password">
                {t("auth.password")}
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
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
            <p role="alert" className="text-sm text-danger bg-danger/10 border border-danger/35 border-l-3 border-l-danger rounded-[4px] px-3.5 py-2.5">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-primary bg-primary/10 border border-primary/35 border-l-3 border-l-primary rounded-[4px] px-3.5 py-2.5">
              {message}
            </p>
          )}
          <button className="btn-primary h-11 w-full" disabled={busy || !email}>
            {mode === "login" ? t("auth.login") : mode === "register" ? t("auth.register") : t("common.send")}
          </button>
        </form>

        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 mt-4 pt-3 border-t border-line text-xs font-semibold">
          <button className="text-primary hover:underline text-left py-1.5" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? `${t("auth.noAccount")} ${t("auth.register")}` : `${t("auth.haveAccount")} ${t("auth.login")}`}
          </button>
          {mode === "login" && (
            <button className="text-muted hover:text-text hover:underline py-1.5" onClick={() => setMode("reset")}>
              {t("auth.forgot")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
