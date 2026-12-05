import { Play } from "lucide-react";
import { optionKey, useT } from "../i18n";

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

function Choice<T extends string>({
  name,
  legend,
  value,
  options,
  label,
  hint,
  note,
  onChange,
  compact = false,
  span = false,
}: {
  name: string;
  legend: string;
  value: T;
  options: readonly T[];
  label(v: T): string;
  hint?(v: T): string;
  note?: string;
  onChange(v: T): void;
  compact?: boolean;
  span?: boolean;
}) {
  return (
    <fieldset className={`jsetup-group${span ? " jsetup-span" : ""}`}>
      <legend>{legend}</legend>
      <div className="jsetup-options" data-count={options.length} data-compact={compact ? "true" : undefined}>
        {options.map((v) => (
          <label key={v} className="jsetup-option" data-checked={v === value ? "true" : "false"}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} />
            <b>{label(v)}</b>
          </label>
        ))}
      </div>
      {(note || hint) && <p className="jsetup-hint">{note ?? hint?.(value)}</p>}
    </fieldset>
  );
}

function Toggle({ name, checked, label, onChange }: { name: string; checked: boolean; label: string; onChange(v: boolean): void }) {
  return (
    <label className="jsetup-option" data-checked={checked ? "true" : "false"}>
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <b>{label}</b>
    </label>
  );
}

/**
 * Shown before a Bura match starts: match length first, then the table rules that stay fixed.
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
  const targets = (kind === "bura3" ? BURA3_TARGETS : BURA5_TARGETS).map(String);
  const title = kind === "bura3" ? t("gx.bura3.setupTitle") : t("gx.bura5.setupTitle");
  const text = kind === "bura3" ? t("gx.bura3.setupText") : t("gx.bura5.setupText");
  const targetHint = kind === "bura3" ? t("gx.bura3.targetHint") : t("gx.bura5.targetHint");
  const opt = (key: string) => t(optionKey(kind, "label", key));
  const val = (key: string) => t(optionKey(kind, "value", key));
  const hint = (key: string) => t(optionKey(kind, "hint", key));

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
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
      </div>

      <div className="jsetup-grid">
        <Choice
          name="target"
          legend={opt("targetPoints")}
          value={String(rules.targetPoints)}
          options={targets}
          label={(v) => v}
          note={targetHint}
          onChange={(v) => onChange({ targetPoints: Number(v) })}
          compact
          span
        />
        <Choice
          name="gameType"
          legend={opt("gameType")}
          value={rules.gameType}
          options={["partyDavi", "normal"] as const}
          label={(v) => val(v)}
          hint={(v) => hint(v)}
          onChange={(gameType) => onChange({ gameType })}
        />
        <Choice
          name="malutka"
          legend={opt("malutkaMode")}
          value={rules.malutkaMode}
          options={["outOfTurn", "byTurn"] as const}
          label={(v) => val(v)}
          hint={(v) => hint(v)}
          onChange={(malutkaMode) => onChange({ malutkaMode })}
        />
        {kind === "bura5" && (
          <Choice
            name="players"
            legend={t("gx.bura5.players")}
            value={rules.players === 4 ? "teams" : "duel"}
            options={["duel", "teams"] as const}
            label={(v) => t(`gx.bura5.modes.${v}`)}
            hint={(v) => t(`gx.bura5.modeHints.${v}`)}
            onChange={(v) => onChange({ players: v === "teams" ? 4 : 2 })}
            span
          />
        )}
        <fieldset className="jsetup-group jsetup-span">
          <legend>{kind === "bura3" ? t("gx.bura3.rules") : t("gx.bura5.rules")}</legend>
          <div className="jsetup-options" data-count={kind === "bura3" ? 3 : 1}>
            {kind === "bura3" ? (
              <>
                <Toggle name="royal" checked={rules.royalBura} label={opt("royalBura")} onChange={(royalBura) => onChange({ royalBura })} />
                <Toggle name="fast" checked={rules.fast} label={opt("fast")} onChange={(fast) => onChange({ fast })} />
                <Toggle name="memory" checked={rules.memoryAid} label={opt("memoryAid")} onChange={(memoryAid) => onChange({ memoryAid })} />
              </>
            ) : (
              <Toggle name="any" checked={rules.malutkaAnySuit} label={opt("malutkaAnySuit")} onChange={(malutkaAnySuit) => onChange({ malutkaAnySuit })} />
            )}
          </div>
        </fieldset>
      </div>

      <div className="jsetup-footer">
        <button type="submit" className="btn-primary btn-lg w-full sm:w-auto sm:px-8 shrink-0">
          <Play size={14} className="fill-current" /> {t("joker.start")}
        </button>
      </div>
    </form>
  );
}
