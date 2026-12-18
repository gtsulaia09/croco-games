import { useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { useT } from "../../i18n";
import { Modal } from "../../components/ui";

/** A small "i" button in the game bar; it opens a window with the game facts. */
export function GameInfoButton({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const label = t("game.info");
  return (
    <>
      <button type="button" className="phud-btn phud-info-btn" onClick={() => setOpen(true)} aria-label={label} title={label}>
        <Info size={15} aria-hidden="true" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={label}>
        <div className="phud-info">{children}</div>
      </Modal>
    </>
  );
}
