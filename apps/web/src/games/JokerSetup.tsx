import { useT } from "../i18n";
import { JOKER_KHISHTI, JOKER_NINE_TRUMP, JOKER_PREMIA, type JokerKhishti, type JokerNineTrump, type JokerPremia } from "./options";
import { MoreRules, RuleChoice, RuleList, RulesSheet } from "./RulesSheet";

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

/**
 * Joker table rules: three everyday choices, two rarely changed ones behind "More rules", and one
 * Start button. The defaults are the usual house rules, so most players just press Start.
 */
export function JokerSetup({ rules, onChange, onStart }: { rules: JokerTableRules; onChange(patch: Partial<JokerTableRules>): void; onStart(): void }) {
  const t = useT();
  return (
    <RulesSheet title={t("joker.setupTitle")} text={t("rulesSheet.text")} startLabel={t("joker.start")} onStart={onStart}>
      <RuleList>
        <RuleChoice
          name="ruleset"
          label={t("opt.ruleset")}
          value={rules.ruleset}
          options={["standard", "nines"] as const}
          optionLabel={(v) => t(`joker.rulesets.${v}`)}
          onChange={(ruleset) => onChange({ ruleset })}
        />
        <RuleChoice
          name="players"
          label={t("gx.joker.players")}
          value={rules.pairs ? "pairs" : "solo"}
          options={["solo", "pairs"] as const}
          optionLabel={(v) => t(`gx.joker.setup.modes.${v}`)}
          onChange={(v) => onChange({ pairs: v === "pairs" })}
        />
        <RuleChoice
          name="premia"
          label={t("opt.setBonus")}
          value={rules.setBonus}
          options={JOKER_PREMIA}
          optionLabel={(v) => t(`opt.values.${v}`)}
          hint={t(`opt.hints.${rules.setBonus}`)}
          onChange={(setBonus) => onChange({ setBonus })}
        />
      </RuleList>

      <MoreRules
        label={t("rulesSheet.more")}
        summary={`${t(`gx.joker.setup.trump.${rules.nineTrump}`)} · ${t("opt.hist")}: ${khishtiLabel(t, rules.hist)}`}
        changed={rules.nineTrump !== DEFAULT_JOKER_RULES.nineTrump || rules.hist !== DEFAULT_JOKER_RULES.hist}
      >
        <RuleChoice
          name="nineTrump"
          label={t("opt.nineTrump")}
          value={rules.nineTrump}
          options={JOKER_NINE_TRUMP}
          optionLabel={(v) => t(`gx.joker.setup.trump.${v}`)}
          onChange={(nineTrump) => onChange({ nineTrump })}
        />
        <RuleChoice
          name="khishti"
          label={t("opt.hist")}
          value={rules.hist}
          options={JOKER_KHISHTI}
          optionLabel={(v) => khishtiLabel(t, v)}
          hint={t(`opt.hints.${rules.hist}`)}
          onChange={(hist) => onChange({ hist })}
        />
      </MoreRules>
    </RulesSheet>
  );
}
