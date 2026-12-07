/** Administrator second factor: enrollment, unlock (step-up) and the per-action code confirmation. */
import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { post, setStepUp } from "../../lib/api";
import { encodeQr, qrSvgPath } from "../../lib/qr";
import { useT } from "../../i18n";
import { ErrorText, Modal, Spinner } from "../../components/ui";

/** Asks for a fresh authenticator code before a sensitive action (granting roles, platform settings). */
export function ConfirmCode({ onDone }: { onDone(ok: boolean): void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useCallback(() => onDone(false), [onDone]);
  return (
    <Modal open onClose={cancel} title={t("admin.confirmTitle")}>
      <form
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          post<{ stepUpToken: string; expiresAt: number }>("/api/admin/mfa/verify", { code: code.trim() })
            .then((r) => {
              setStepUp(r.stepUpToken, r.expiresAt);
              onDone(true);
            })
            .catch((err: unknown) => {
              setError(err);
              setCode("");
            })
            .finally(() => setBusy(false));
        }}
      >
        <p className="text-sm text-text-2">{t("admin.confirmBody")}</p>
        <label>
          <span className="label">{t("admin.code")}</span>
          <input
            className="input font-mono text-center text-lg tracking-[0.25em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="\d{6}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </label>
        <ErrorText error={error} />
        <button className="btn-primary h-11" disabled={busy}>
          {t("admin.verify")}
        </button>
      </form>
    </Modal>
  );
}

export function MfaGate({ enrolled, onUnlocked }: { enrolled: boolean; onUnlocked(): void }) {
  const t = useT();
  const [setup, setSetup] = useState<{ otpauthUri: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enrolled) post<{ otpauthUri: string; secret: string }>("/api/admin/mfa/enroll/start").then(setSetup).catch(setError);
  }, [enrolled]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (!enrolled) {
        const r = await post<{ recoveryCodes: string[]; stepUpToken: string; expiresAt: number }>("/api/admin/mfa/enroll/confirm", { code });
        setStepUp(r.stepUpToken, r.expiresAt);
        setCodes(r.recoveryCodes);
      } else {
        const r = await post<{ stepUpToken: string; expiresAt: number }>(recovery ? "/api/admin/mfa/recover" : "/api/admin/mfa/verify", { code: code.trim().toLowerCase() });
        setStepUp(r.stepUpToken, r.expiresAt);
        onUnlocked();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      setCode("");
    }
  }

  if (codes)
    return (
      <div className="card p-6 max-w-md mx-auto mt-8 grid gap-4 border-gold/45">
        <h1 className="font-black text-lg text-text">{t("admin.recoveryTitle")}</h1>
        <p className="text-sm text-text-2">{t("admin.recoveryBody")}</p>
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm panel-inset p-3.5 text-gold">
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button className="btn-primary h-11" onClick={onUnlocked}>
          {t("common.continue")}
        </button>
      </div>
    );

  return (
    <form
      className="card overflow-hidden max-w-md mx-auto mt-8 border-gold/40"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="bg-surface-2 px-6 py-5 border-b border-line flex items-center gap-3">
        <span className="size-10 rounded-[3px] bg-gold/15 border border-gold/40 text-gold flex items-center justify-center">
          <ShieldCheck size={20} />
        </span>
        <h1 className="font-black text-base text-text">{enrolled ? t("admin.stepUpTitle") : t("admin.mfaSetupTitle")}</h1>
      </div>
      <div className="p-6 grid gap-4">
        {!enrolled && (
          <>
            <p className="text-sm text-text-2 leading-relaxed">{t("admin.mfaSetupBody")}</p>
            {setup ? (
              <div className="grid grid-cols-1 gap-3">
                <ol className="text-sm text-text-2 grid gap-1 list-decimal pl-5">
                  <li>{t("admin.mfaStep1")}</li>
                  <li>{t("admin.mfaStep2")}</li>
                  <li>{t("admin.mfaStep3")}</li>
                </ol>
                <QrImage text={setup.otpauthUri} label={t("admin.qrLabel")} />
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted">{t("admin.cantScan")}</summary>
                  <span className="label mt-2">{t("admin.secret")}</span>
                  <code className="block font-mono text-sm break-all panel-inset p-3 select-all text-gold">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
                </details>
              </div>
            ) : (
              <Spinner />
            )}
          </>
        )}
        <label>
          <span className="label">{recovery ? t("admin.recoveryCode") : t("admin.code")}</span>
          <input
            className="input font-mono text-center text-lg tracking-[0.25em]"
            inputMode={recovery ? "text" : "numeric"}
            autoComplete="one-time-code"
            maxLength={recovery ? 19 : 6}
            pattern={recovery ? "[a-z2-7]{4}(-[a-z2-7]{4}){3}" : "\\d{6}"}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
        </label>
        <ErrorText error={error} />
        <button className="btn-primary h-11" disabled={busy}>
          {t("admin.verify")}
        </button>
        {enrolled && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => setRecovery((r) => !r)}>
            {recovery ? t("admin.code") : t("admin.useRecovery")}
          </button>
        )}
      </div>
    </form>
  );
}

/** The authenticator setup link as a QR code (drawn locally: the secret never leaves the page). */
function QrImage({ text, label }: { text: string; label: string }) {
  const qr = encodeQr(text);
  const box = qr.size + 8;
  return (
    <div className="justify-self-center rounded-[3px] bg-white p-3 shadow-lg">
      <svg viewBox={`0 0 ${box} ${box}`} width={224} height={224} role="img" aria-label={label} shapeRendering="crispEdges">
        <rect width={box} height={box} fill="#ffffff" />
        <path d={qrSvgPath(qr)} fill="#000000" />
      </svg>
    </div>
  );
}
