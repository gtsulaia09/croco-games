import { useState } from "react";
import { useT } from "../i18n";
import { Modal } from "./ui";

/** Join a table with an invite code or a pasted invite link. */
export function InviteCodeDialog({ open, onClose, onCode }: { open: boolean; onClose(): void; onCode(code: string): void }) {
  const t = useT();
  const [raw, setRaw] = useState("");
  const extracted = raw.trim().replace(/^.*#\/invite\//, "").replace(/[^A-Za-z0-9_-]/g, "");
  return (
    <Modal open={open} onClose={onClose} title={t("rooms.joinWithCode")}>
      <form
        className="grid grid-cols-1 gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (extracted.length >= 22) {
            onClose();
            onCode(extracted);
          }
        }}
      >
        <label className="label" htmlFor="invite-code-input">{t("rooms.enterInviteCode")}</label>
        <input id="invite-code-input" className="input font-mono" value={raw} onChange={(e) => setRaw(e.target.value)} maxLength={200} />
        <button className="btn-primary h-10.5" disabled={extracted.length < 22}>
          {t("rooms.join")}
        </button>
      </form>
    </Modal>
  );
}
