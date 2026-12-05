import { Play, ScrollText } from "lucide-react";
import { useT } from "../i18n";
import { JOKER_KHISHTI, JOKER_NINE_TRUMP, JOKER_PREMIA, type JokerKhishti, type JokerNineTrump, type JokerPremia } from "./options";

export type JokerRuleset = "standard" | "nines";

export interface JokerTableRules {
  ruleset: JokerRuleset;
  setBonus: JokerPremia;
  hist: JokerKhishti;
  /** Nine-card deals: the player after the dealer declares trump, or the dealer's last card shows it. */
  nineTrump: JokerNineTrump;
  /** Pairs (2 v 2): partners opposite, team score = sum of the partners' scores. */
  pairs: boolean;
}

export const DEFAULT_JOKER_RULES: JokerTableRules = { ruleset: "standard", setBonus: "eraseLast", hist: "perCard", nineTrump: "choose", pairs: false };

/** Reads table rules from URL parameters, falling back to the defaults for anything unknown. */
export function jokerRulesFromParams(params: URLSearchParams): JokerTableRules {
  const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
  return {
    ruleset: pick(params.get("ruleset"), ["standard", "nines"] as const, DEFAULT_JOKER_RULES.ruleset),
    setBonus: pick(params.get("premia"), JOKER_PREMIA, DEFAULT_JOKER_RULES.setBonus),
    hist: pick(params.get("khishti"), JOKER_KHISHTI, DEFAULT_JOKER_RULES.hist),
    nineTrump: pick(params.get("trump"), JOKER_NINE_TRUMP, DEFAULT_JOKER_RULES.nineTrump),
    pairs: params.get("pairs") === "1",
  };
}

export function jokerRulesToParams(rules: JokerTableRules): Record<string, string> {
  const out: Record<string, string> = {};
  if (rules.ruleset !== DEFAULT_JOKER_RULES.ruleset) out.ruleset = rules.ruleset;
  if (rules.setBonus !== DEFAULT_JOKER_RULES.setBonus) out.premia = rules.setBonus;
  if (rules.hist !== DEFAULT_JOKER_RULES.hist) out.khishti = rules.hist;
  if (rules.nineTrump !== DEFAULT_JOKER_RULES.nineTrump) out.trump = rules.nineTrump;
  if (rules.pairs) out.pairs = "1";
  return out;
}

function Choice<T extends string>({
  index,
  name,
  legend,
  value,
  options,
  label,
  hint,
  onChange,
  span = false,
}: {
  index: string;
  name: string;
  legend: string;
  value: T;
  options: readonly T[];
  label(v: T): string;
  hint?(v: T): string;
  onChange(v: T): void;
  span?: boolean;
}) {
  return (
    <fieldset className={`jsetup-group${span ? " jsetup-span" : ""}`}>
      <legend>
        {index} · {legend}
      </legend>
      <div className="jsetup-options" data-count={options.length}>
        {options.map((v) => (
          <label key={v} className="jsetup-option" data-checked={v === value ? "true" : "false"}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} />
            <b>{label(v)}</b>
            {hint && <span>{hint(v)}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Tournament Joker Rule Sheet: numbered 2-column architectural ledger so every option and the
 * single primary Start action stay comfortable above the fold.
 */
export function JokerSetup({ rules, onChange, onStart }: { rules: JokerTableRules; onChange(patch: Partial<JokerTableRules>): void; onStart(): void }) {
  const t = useT();
  return (
    <form
      className="jsetup fade-in"
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <div className="jsetup-head">
        <div className="jsetup-head-main">
          <span className="jsetup-icon">
            <ScrollText size={18} />
          </span>
          <div className="min-w-0">
            <h2>{t("joker.setupTitle")}</h2>
            <p>{t("joker.setupText")}</p>
          </div>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted hidden sm:inline">
          {rules.ruleset === "nines" ? "16" : "24"} · {rules.pairs ? "2 × 2" : "4P"}
        </span>
      </div>

      <div className="jsetup-grid">
        <Choice
          index="01"
          name="ruleset"
          legend={t("opt.ruleset")}
          value={rules.ruleset}
          options={["standard", "nines"] as const}
          label={(v) => t(`joker.rulesets.${v}`)}
          onChange={(ruleset) => onChange({ ruleset })}
        />
        <Choice
          index="02"
          name="players"
          legend={t("gx.joker.players")}
          value={rules.pairs ? "pairs" : "solo"}
          options={["solo", "pairs"] as const}
          label={(v) => t(`gx.joker.modes.${v}`)}
          hint={(v) => t(`gx.joker.modeHints.${v}`)}
          onChange={(v) => onChange({ pairs: v === "pairs" })}
        />
        <Choice
          index="03"
          name="premia"
          legend={t("opt.setBonus")}
          value={rules.setBonus}
          options={JOKER_PREMIA}
          label={(v) => t(`opt.values.${v}`)}
          hint={(v) => t(`opt.hints.${v}`)}
          onChange={(setBonus) => onChange({ setBonus })}
        />
        <Choice
          index="04"
          name="nineTrump"
          legend={t("opt.nineTrump")}
          value={rules.nineTrump}
          options={JOKER_NINE_TRUMP}
          label={(v) => t(`opt.values.${v}`)}
          hint={(v) => t(`opt.hints.${v}`)}
          onChange={(nineTrump) => onChange({ nineTrump })}
        />
        <Choice
          index="05"
          name="khishti"
          legend={t("opt.hist")}
          value={rules.hist}
          options={JOKER_KHISHTI}
          label={(v) => t(`opt.values.${v}`)}
          onChange={(hist) => onChange({ hist })}
          span
        />
      </div>

      <div className="jsetup-footer">
        <p className="jsetup-note">{t(`opt.hints.${rules.hist}`)}</p>
        <button type="submit" className="btn-primary btn-lg w-full sm:w-auto sm:px-8 shrink-0">
          <Play size={14} className="fill-current" /> {t("joker.start")}
        </button>
      </div>
    </form>
  );
}
