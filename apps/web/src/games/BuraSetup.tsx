import { optionKey, useT } from "../i18n";
import { MoreRules, RuleChoice, RuleList, RuleSwitch, RulesSheet } from "./RulesSheet";

export type BuraKind = "bura3" | "bura5";
export type BuraGameType = "partyDavi" | "normal";
export type BuraMalutka = "outOfTurn" | "byTurn";

/** Choices made before the first card. The engine keeps them fixed for the match. */
export interface BuraTableRules {
  targetPoints: number;
  gameType: BuraGameType;
  malutkaMode: BuraMalutka;
  royalBura: boolean;
  fast: boolean;
  memoryAid: boolean;
  malutkaAnySuit: boolean;
  players: 2 | 4;
}

const BURA3_TARGETS = [1, 3, 5, 7, 9, 11] as const;
const BURA5_TARGETS = [6, 11, 21] as const;

export function defaultBuraRules(): BuraTableRules {
  return {
    targetPoints: 11,
    gameType: "partyDavi",
    malutkaMode: "outOfTurn",
    royalBura: false,
    fast: false,
    memoryAid: false,
    malutkaAnySuit: false,
    players: 2,
  };
}

export function buraRulesFromParams(kind: BuraKind, params: URLSearchParams): BuraTableRules {
  const base = defaultBuraRules();
  const targets = kind === "bura3" ? BURA3_TARGETS : BURA5_TARGETS;
  const target = Number(params.get("to"));
  const gameType = params.get("type");
  const malutka = params.get("malutka");
  return {
    ...base,
    targetPoints: (targets as readonly number[]).includes(target) ? target : base.targetPoints,
    gameType: gameType === "normal" || gameType === "partyDavi" ? gameType : base.gameType,
    malutkaMode: malutka === "byTurn" || malutka === "outOfTurn" ? malutka : base.malutkaMode,
    royalBura: kind === "bura3" && params.get("royal") === "1",
    fast: kind === "bura3" && params.get("fast") === "1",
    memoryAid: kind === "bura3" && params.get("memory") === "1",
    malutkaAnySuit: kind === "bura5" && params.get("any") === "1",
    players: kind === "bura5" && params.get("players") === "4" ? 4 : 2,
  };
}

export function buraRulesToParams(kind: BuraKind, rules: BuraTableRules): Record<string, string> {
  const out: Record<string, string> = {};
  if (rules.targetPoints !== 11) out.to = String(rules.targetPoints);
  if (rules.gameType !== "partyDavi") out.type = rules.gameType;
  if (rules.malutkaMode !== "outOfTurn") out.malutka = rules.malutkaMode;
  if (kind === "bura3") {
    if (rules.royalBura) out.royal = "1";
    if (rules.fast) out.fast = "1";
    if (rules.memoryAid) out.memory = "1";
  } else {
    if (rules.malutkaAnySuit) out.any = "1";
    if (rules.players === 4) out.players = "4";
  }
  return out;
}

/** Config object the engine schema accepts. */
export function buraRulesToConfig(kind: BuraKind, rules: BuraTableRules): Record<string, unknown> {
  if (kind === "bura3") {
    return {
      targetPoints: rules.targetPoints,
      gameType: rules.gameType,
      malutkaMode: rules.malutkaMode,
      royalBura: rules.royalBura,
      fast: rules.fast,
      memoryAid: rules.memoryAid,
    };
  }
  return {
    targetPoints: rules.targetPoints,
    gameType: rules.gameType,
    malutkaMode: rules.malutkaMode,
    malutkaAnySuit: rules.malutkaAnySuit,
  };
}

/**
 * Bura table rules: players (Bura 5), match length and game type up front; malutka and the
 * on/off extras under "More rules"; one Start button. Defaults are the usual house rules.
 */
export function BuraSetup({
  kind,
  rules,
  onChange,
  onStart,
}: {
  kind: BuraKind;
  rules: BuraTableRules;
  onChange(patch: Partial<BuraTableRules>): void;
  onStart(): void;
}) {
  const t = useT();
  const base = defaultBuraRules();
  const targets = (kind === "bura3" ? BURA3_TARGETS : BURA5_TARGETS).map(String);
  const title = kind === "bura3" ? t("gx.bura3.setupTitle") : t("gx.bura5.setupTitle");
  const opt = (key: string) => t(optionKey(kind, "label", key));
  const val = (key: string) => t(optionKey(kind, "value", key));
  // Bura 3's long malutka values repeat the row name ("Malutka out of turn"); use its short ones.
  const malutka = (v: BuraMalutka) => (kind === "bura3" ? t(`gx.bura3.setup.malutka.${v}`) : val(v));
  const partyHint = kind === "bura3" ? t("gx.bura3.setup.partyDavi") : t("gx.bura5.setup.partyDavi");

  const extras =
    kind === "bura3"
      ? [
          { name: "royal", on: rules.royalBura, label: t("gx.bura3.setup.royalBura"), note: t("gx.bura3.setup.royalBuraNote"), set: (royalBura: boolean) => onChange({ royalBura }) },
          { name: "fast", on: rules.fast, label: t("gx.bura3.setup.fast"), note: t("gx.bura3.setup.fastNote"), set: (fast: boolean) => onChange({ fast }) },
          { name: "memory", on: rules.memoryAid, label: t("gx.bura3.setup.memoryAid"), note: t("gx.bura3.setup.memoryAidNote"), set: (memoryAid: boolean) => onChange({ memoryAid }) },
        ]
      : [{ name: "any", on: rules.malutkaAnySuit, label: opt("malutkaAnySuit"), note: undefined, set: (malutkaAnySuit: boolean) => onChange({ malutkaAnySuit }) }];
  const summary = [`${opt("malutkaMode")}: ${malutka(rules.malutkaMode)}`, ...extras.filter((x) => x.on).map((x) => x.label)].join(" · ");

  return (
    <RulesSheet title={title} text={t("rulesSheet.text")} startLabel={t("joker.start")} onStart={onStart}>
      <RuleList>
        {kind === "bura5" && (
          <RuleChoice
            name="players"
            label={t("gx.bura5.players")}
            value={rules.players === 4 ? "teams" : "duel"}
            options={["duel", "teams"] as const}
            optionLabel={(v) => t(`gx.bura5.modes.${v}`)}
            onChange={(v) => onChange({ players: v === "teams" ? 4 : 2 })}
          />
        )}
        <RuleChoice name="target" label={opt("targetPoints")} value={String(rules.targetPoints)} options={targets} optionLabel={(v) => v} onChange={(v) => onChange({ targetPoints: Number(v) })} />
        <RuleChoice
          name="gameType"
          label={opt("gameType")}
          value={rules.gameType}
          options={["partyDavi", "normal"] as const}
          optionLabel={(v) => val(v)}
          hint={rules.gameType === "partyDavi" ? partyHint : t(optionKey(kind, "hint", "normal"))}
          onChange={(gameType) => onChange({ gameType })}
        />
      </RuleList>

      <MoreRules label={t("rulesSheet.more")} summary={summary} changed={rules.malutkaMode !== base.malutkaMode || extras.some((x) => x.on)}>
        <RuleChoice
          name="malutka"
          label={opt("malutkaMode")}
          value={rules.malutkaMode}
          options={["outOfTurn", "byTurn"] as const}
          optionLabel={malutka}
          hint={t(optionKey(kind, "hint", rules.malutkaMode))}
          onChange={(malutkaMode) => onChange({ malutkaMode })}
        />
        {extras.map((x) => (
          <RuleSwitch key={x.name} name={x.name} label={x.label} hint={x.note} checked={x.on} onChange={x.set} />
        ))}
      </MoreRules>
    </RulesSheet>
  );
}
