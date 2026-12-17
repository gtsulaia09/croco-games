import { useState } from "react";
import type { HandSummary } from "@corpo/game-engine/games/poker";
import { useT } from "../../i18n";
import { saveDeck, storedDeck, type DeckColours } from "../../lib/deck";
import { PlayingCard } from "../cards";
import { SoundToggle } from "../sound/SoundToggle";
import { fullMotion } from "../ui/pace";
import type { MotionPref } from "./hooks";
import { fmt } from "./Seat";

export interface DrawerProps {
  history: HandSummary[];
  name: (seat: number) => string;
  motion: MotionPref;
  onMotion(pref: MotionPref): void;
}

/** Hand history and table settings, folded away under the table. */
export function Drawer({ history, name, motion, onMotion }: DrawerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [deck, setDeck] = useState<DeckColours>(storedDeck);
  const chooseDeck = (d: DeckColours) => {
    setDeck(d);
    saveDeck(d);
  };
  return (
    <details className="pk-drawer" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("gx.poker.drawer")}</summary>
      {open && (
        <div className="pk-drawer-body">
          <section aria-labelledby="pk-history-title">
            <h3 id="pk-history-title">{t("gx.poker.history")}</h3>
            {history.length === 0 ? (
              <p className="pk-hint">{t("gx.poker.historyEmpty")}</p>
            ) : (
              <ol className="pk-history">
                {history.map((h) => (
                  <li key={h.handNumber}>
                    <span className="pk-history-num">{t("gx.poker.handN", { n: h.handNumber })}</span>
                    <span className="pk-history-board" aria-label={h.board.join(" ")}>
                      {h.board.map((c) => (
                        <PlayingCard key={c} card={c} size="mini" />
                      ))}
                    </span>
                    <span className="pk-history-result">
                      {h.awards.map((a, i) => (
                        <span key={i}>
                          {t("poker.won", { name: name(a.seat), amount: fmt(a.amount) })}
                          {a.category ? ` · ${t(`poker.hands.${a.category}`)}` : ""}
                        </span>
                      ))}
                      {h.uncontested && <span className="pk-hint">{t("gx.poker.uncontested")}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section aria-labelledby="pk-settings-title">
            <h3 id="pk-settings-title">{t("gx.poker.settings")}</h3>
            <fieldset className="pk-choice">
              <legend>{t("gx.poker.deck")}</legend>
              {(["two", "four"] as const).map((d) => (
                <label key={d}>
                  <input type="radio" name="pk-deck" value={d} checked={deck === d} onChange={() => chooseDeck(d)} />
                  {d === "two" ? t("gx.poker.deckTwo") : t("gx.poker.deckFour")}
                </label>
              ))}
            </fieldset>
            <fieldset className="pk-choice">
              <legend>{t("gx.poker.motion")}</legend>
              {(["full", "reduced"] as const).map((m) => (
                <label key={m}>
                  <input type="radio" name="pk-motion" value={m} checked={motion === m} onChange={() => onMotion(m)} />
                  {m === "full" ? t("gx.poker.motionFull") : t("gx.poker.motionReduced")}
                </label>
              ))}
              {!fullMotion() && <p className="pk-hint">{t("gx.poker.motionSystem")}</p>}
            </fieldset>
            <div className="pk-choice">
              <span className="pk-choice-title">{t("gx.poker.sound")}</span>
              <SoundToggle className="pk-preset pk-sound" showLabel />
            </div>
          </section>
        </div>
      )}
    </details>
  );
}
