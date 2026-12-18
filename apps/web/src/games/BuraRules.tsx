import { useState } from "react";
import { ScrollText } from "lucide-react";
import { optionKey, useT } from "../i18n";
import { Modal } from "../components/ui";
import type { BuraGameType, BuraKind, BuraMalutka } from "./BuraSetup";

/** The rules actually in force at this table, read from the live view or the setup. */
export interface BuraMatchRules {
  targetPoints: number;
  gameType: BuraGameType;
  malutkaMode: BuraMalutka;
  royalBura?: boolean;
  malutkaAnySuit?: boolean;
  teams?: boolean;
}

function Section({ title, children }: { title: string; children: string }) {
  return (
    <section className="rules-sec">
      <h3 className="rules-sec-h">{title}</h3>
      <p className="text-sm text-text-2 mt-1 leading-relaxed">{children}</p>
    </section>
  );
}

export function BuraRulesModal({ open, onClose, kind, rules }: { open: boolean; onClose(): void; kind: BuraKind; rules: BuraMatchRules }) {
  const t = useT();
  const title = kind === "bura3" ? t("gx.bura3.rules") : t("gx.bura5.rules");
  const head = (key: "length" | "color" | "play" | "hand" | "stakes") => (kind === "bura3" ? t(`gx.bura3.heads.${key}`) : t(`gx.bura5.heads.${key}`));
  const guide = (key: string, params?: Record<string, string | number>) => (kind === "bura3" ? t(`gx.bura3.guide.${key}`, params) : t(`gx.bura5.guide.${key}`, params));
  const stakeHint = t(optionKey(kind, "hint", rules.gameType));
  const malutkaHint = t(optionKey(kind, "hint", rules.malutkaMode));

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <div className="grid gap-4">
        <ul className="ok-rules" aria-label={title}>
          <li>
            {t("table.target", { n: rules.targetPoints })}
          </li>
          <li>
            {t("bura.points")}: {t("bura.cardValues")}
          </li>
          <li>
            <b>{t(optionKey(kind, "value", rules.gameType))}</b>
          </li>
          <li>
            <b>{t(optionKey(kind, "value", rules.malutkaMode))}</b>
          </li>
          {kind === "bura3" && rules.royalBura && <li>{t("gx.bura3.royal")}</li>}
          {kind === "bura5" && rules.teams && <li>{t("gx.bura5.modes.teams")}</li>}
        </ul>
        <Section title={head("length")}>{guide("length", { n: rules.targetPoints })}</Section>
        <Section title={head("color")}>{guide("color")}</Section>
        <Section title={head("play")}>{`${guide("play")} ${malutkaHint}`}</Section>
        <Section title={head("hand")}>
          {`${guide("var")} ${guide("bura")} ${guide("points")}${kind === "bura3" && rules.royalBura ? ` ${guide("royal")}` : ""}${kind === "bura5" && rules.malutkaAnySuit ? ` ${guide("anySuit")}` : ""}${kind === "bura5" && rules.teams ? ` ${guide("teams")}` : ""}`}
        </Section>
        <Section title={head("stakes")}>{rules.gameType === "partyDavi" ? `${stakeHint} ${guide("crawford")}` : stakeHint}</Section>
      </div>
    </Modal>
  );
}

/** Rules button for the table bar. Opens the sheet without leaving the match. */
export function BuraRulesButton({ kind, rules }: { kind: BuraKind; rules: BuraMatchRules }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const label = kind === "bura3" ? t("gx.bura3.rules") : t("gx.bura5.rules");
  return (
    <>
      <button type="button" className="phud-btn" onClick={() => setOpen(true)} aria-label={label} title={label}>
        <ScrollText size={15} /> <span>{label}</span>
      </button>
      <BuraRulesModal open={open} onClose={() => setOpen(false)} kind={kind} rules={rules} />
    </>
  );
}
