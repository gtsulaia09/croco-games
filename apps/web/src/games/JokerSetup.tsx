import { useId, useState } from "react";
import { ChevronDown, Play } from "lucide-react";
import { useT } from "../i18n";
import { JOKER_KHISHTI, JOKER_NINE_TRUMP, JOKER_PREMIA, type JokerKhishti, type JokerNineTrump, type JokerPremia } from "./options";
import "./jokerSetup.css";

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

/** Khishti choices as the score sheet shows them: "× cards", then the fixed penalty in sheet points. */
function khishtiLabel(t: ReturnType<typeof useT>, v: JokerKhishti): string {
  return v === "perCard" ? t("gx.joker.setup.perCard") : `−${(Number(v.replace("fixed", "")) / 100).toFixed(1)}`;
}

/** One setting: its name on the left, a segmented radio group on the right (stacked on phones). */
function Setting<T extends string>({
  name,
  label,
  value,
  options,
  optionLabel,
  hint,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: readonly T[];
  optionLabel(v: T): string;
  hint?: string;
  onChange(v: T): void;
}) {
  const id = useId();
  return (
    <div className="jrules-row">
      <span className="jrules-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="jrules-seg" role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} data-count={options.length}>
        {options.map((v) => (
          <label key={v} className="jrules-opt" data-checked={v === value ? "true" : "false"}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} />
            <span>{optionLabel(v)}</span>
          </label>
        ))}
      </div>
      {hint && (
        <p className="jrules-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * Joker table rules: three everyday choices, two rarely changed ones behind "More rules", and one
 * Start button. The defaults are the usual house rules, so most players just press Start.
 */
export function JokerSetup({ rules, onChange, onStart }: { rules: JokerTableRules; onChange(patch: Partial<JokerTableRules>): void; onStart(): void }) {
  const t = useT();
  // Open "More rules" when a link already changed one of them, so nothing is set out of sight.
  const [moreOpen, setMoreOpen] = useState(() => rules.nineTrump !== DEFAULT_JOKER_RULES.nineTrump || rules.hist !== DEFAULT_JOKER_RULES.hist);
  return (
    <form
      className="jrules fade-in"
      aria-labelledby="jrules-title"
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <header className="jrules-head">
        <h2 id="jrules-title">{t("joker.setupTitle")}</h2>
        <p>{t("gx.joker.setup.text")}</p>
      </header>

      <div className="jrules-list">
        <Setting
          name="ruleset"
          label={t("opt.ruleset")}
          value={rules.ruleset}
          options={["standard", "nines"] as const}
          optionLabel={(v) => t(`joker.rulesets.${v}`)}
          onChange={(ruleset) => onChange({ ruleset })}
        />
        <Setting
          name="players"
          label={t("gx.joker.players")}
          value={rules.pairs ? "pairs" : "solo"}
          options={["solo", "pairs"] as const}
          optionLabel={(v) => t(`gx.joker.setup.modes.${v}`)}
          onChange={(v) => onChange({ pairs: v === "pairs" })}
        />
        <Setting
          name="premia"
          label={t("opt.setBonus")}
          value={rules.setBonus}
          options={JOKER_PREMIA}
          optionLabel={(v) => t(`opt.values.${v}`)}
          hint={t(`opt.hints.${rules.setBonus}`)}
          onChange={(setBonus) => onChange({ setBonus })}
        />
      </div>

      <details className="jrules-more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
        <summary>
          <span>{t("gx.joker.setup.more")}</span>
          {!moreOpen && (
            <span className="jrules-more-now">
              {t(`gx.joker.setup.trump.${rules.nineTrump}`)} · {t("opt.hist")}: {khishtiLabel(t, rules.hist)}
            </span>
          )}
          <ChevronDown size={16} className="jrules-chevron" aria-hidden="true" />
        </summary>
        <div className="jrules-list">
          <Setting
            name="nineTrump"
            label={t("opt.nineTrump")}
            value={rules.nineTrump}
            options={JOKER_NINE_TRUMP}
            optionLabel={(v) => t(`gx.joker.setup.trump.${v}`)}
            onChange={(nineTrump) => onChange({ nineTrump })}
          />
          <Setting
            name="khishti"
            label={t("opt.hist")}
            value={rules.hist}
            options={JOKER_KHISHTI}
            optionLabel={(v) => khishtiLabel(t, v)}
            hint={t(`opt.hints.${rules.hist}`)}
            onChange={(hist) => onChange({ hist })}
          />
        </div>
      </details>

      <button type="submit" className="btn-primary btn-lg jrules-start">
        <Play size={14} className="fill-current" aria-hidden="true" /> {t("joker.start")}
      </button>
    </form>
  );
}
