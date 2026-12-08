/**
 * Mafia role setup, shown from the room before the start. The host picks a starting set (Classic,
 * Sport, Extended, City, Full or Custom), sees the table's balance at a glance (a faction bar, the
 * seats still to fill, blocking problems and balance warnings) and changes roles one faction at a
 * time. Each role is a compact tile (seal, name, one line, copies); opening it shows the full
 * description, its limits and its options. Day / night rules and timers stay folded until asked
 * for. Everyone else sees the same setup read-only.
 *
 * Every change is sent as the room's game config and re-validated by the server. The counts and
 * checks come from the engine's own `summarizeSetup`, so the room and the engine always agree.
 * "Sport" is a template over the engine's rules (FIIM-style: Don, Mafia, Sheriff, Citizens, turn
 * speeches, no abstaining), not a separate engine preset.
 */
import "./text";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Check, ChevronDown, CircleAlert, Lock, Minus, Plus, RotateCcw, Search, SlidersHorizontal, Timer, X } from "lucide-react";
import {
  FACTIONS,
  mafiaConfigSchema,
  resolveRoles,
  ROLES,
  rolesOf,
  summarizeSetup,
  type Faction,
  type MafiaConfig,
  type RoleDef,
} from "@corpo/game-engine/games/mafia";
import { useT, type TFunction } from "../../i18n";
import { RoleSeal } from "./common";
import "../mafia.css";

type Rules = MafiaConfig["rules"];
type Timers = MafiaConfig["timers"];
type Summary = ReturnType<typeof summarizeSetup>;

/** Rule choices offered in the setup (every rule of the engine's schema), grouped by moment of the game. */
const RULE_GROUPS: Array<{ id: string; rules: Array<{ key: keyof Rules; values: readonly (string | number | boolean)[] }> }> = [
  {
    id: "day",
    rules: [
      { key: "firstNight", values: ["introduction", "investigations", "full"] },
      { key: "discussion", values: ["open", "turns"] },
      { key: "nominationLimit", values: [1, 2, 3] },
      { key: "selfNomination", values: [false, true] },
      { key: "defense", values: [true, false] },
    ],
  },
  {
    id: "vote",
    rules: [
      { key: "voting", values: ["open", "secret"] },
      { key: "allowVoteChange", values: [false, true] },
      { key: "allowAbstain", values: [true, false] },
      { key: "majority", values: ["plurality", "majority"] },
      { key: "tie", values: ["revote", "none", "all", "random"] },
    ],
  },
  {
    id: "night",
    rules: [
      { key: "mafiaKill", values: ["leader", "plurality", "unanimous"] },
      { key: "healStopsAll", values: [true, false] },
    ],
  },
  {
    id: "death",
    rules: [
      { key: "reveal", values: ["none", "faction", "role"] },
      { key: "deadChat", values: [true, false] },
      { key: "deadSeeRoles", values: [false, true] },
    ],
  },
  {
    id: "end",
    rules: [
      { key: "townMustKillNeutrals", values: [true, false] },
      { key: "stalemateRounds", values: [2, 3, 4, 5, 6, 8, 10] },
    ],
  },
];

const TIMERS: Array<{ key: keyof Timers; min: number; max: number }> = [
  { key: "intro", min: 10, max: 120 },
  { key: "morning", min: 5, max: 60 },
  { key: "discussion", min: 30, max: 600 },
  { key: "speech", min: 15, max: 180 },
  { key: "nomination", min: 10, max: 120 },
  { key: "defense", min: 10, max: 120 },
  { key: "voting", min: 10, max: 120 },
  { key: "lastWords", min: 5, max: 120 },
  { key: "night", min: 15, max: 180 },
  { key: "revenge", min: 10, max: 60 },
];

/** The sets offered to the host, in the order shown. "sport" is a template, the rest are engine presets. */
const SETS = ["classic", "sport", "extended", "city", "full", "custom"] as const;
type SetId = (typeof SETS)[number];

/** Faction tabs: the Triad is a "special faction" and only shown when it can matter. */
const TAB_ORDER: Faction[] = ["town", "mafia", "neutral", "triad"];

function ruleValueText(t: TFunction, key: keyof Rules, v: string | number | boolean): string {
  if (typeof v === "boolean") return t(v ? "mafia.val.on" : "mafia.val.off");
  if (typeof v === "number") return String(v);
  if (key === "reveal" && v === "none") return t("mafia.ruleVal.nothing");
  return t(`mafia.ruleVal.${v}`);
}

function optionValueText(t: TFunction, v: string | number | boolean): string {
  if (typeof v === "boolean") return t(v ? "mafia.val.on" : "mafia.val.off");
  if (typeof v === "number") return String(v);
  return t(`mafia.val.${v}`);
}

/** Parses whatever the room holds into a full config (defaults filled in); a broken one falls back to Classic. */
export function readMafiaConfig(raw: unknown): MafiaConfig {
  const parsed = mafiaConfigSchema.safeParse(raw ?? {});
  return (parsed.success ? parsed.data : mafiaConfigSchema.parse({})) as MafiaConfig;
}

const SPORT_ROLES = new Set(["don", "mafia", "sheriff", "citizen"]);

/**
 * Sport Mafia (FIIM-style) on the engine's rules: a Don, Mafia (three criminals at ten players),
 * a Sheriff and Citizens; one speech each in turn, open vote, no abstaining, revote on a tie,
 * nothing revealed on death, the Mafia must agree on their shot, no chat for the dead.
 */
export function sportConfig(base: MafiaConfig, players: number): MafiaConfig {
  const n = Math.max(4, players);
  const criminals = Math.max(1, Math.round(n * 0.3));
  const roles: Record<string, number> = { don: 1, sheriff: 1, citizen: n - criminals - 1 };
  if (criminals > 1) roles["mafia"] = criminals - 1;
  return {
    ...base,
    preset: "classic",
    roles,
    rules: {
      ...base.rules,
      firstNight: "introduction",
      discussion: "turns",
      nominationLimit: 1,
      selfNomination: false,
      defense: true,
      voting: "open",
      allowVoteChange: false,
      allowAbstain: false,
      majority: "plurality",
      tie: "revote",
      reveal: "none",
      mafiaKill: "unanimous",
      deadChat: false,
      deadSeeRoles: false,
    },
    timers: { ...base.timers, speech: 60, defense: 30, voting: 20, night: 30 },
  };
}

export function isSport(config: MafiaConfig): boolean {
  const r = config.rules;
  return Boolean(config.roles) && Object.keys(config.roles!).every((id) => SPORT_ROLES.has(id)) && r.discussion === "turns" && !r.allowAbstain && r.mafiaKill === "unanimous" && r.reveal === "none";
}

export function activeSet(config: MafiaConfig): SetId {
  if (isSport(config)) return "sport";
  return config.preset;
}

export function setName(t: TFunction, set: SetId): string {
  return set === "sport" ? t("mafia.cfg.sport") : t(`gx.mafia.values.${set}`);
}

export function MafiaSetup({ gameConfig, players, canEdit, onChange }: { gameConfig: Record<string, unknown>; players: number; canEdit: boolean; onChange(config: MafiaConfig): void }) {
  const t = useT();
  const config = useMemo(() => readMafiaConfig(gameConfig), [gameConfig]);
  const counts = resolveRoles(config, players);
  const summary = summarizeSetup(config, players);
  const set = activeSet(config);
  const [tab, setTab] = useState<Faction>("town");
  const [open, setOpen] = useState<string | null>(null);
  const [onlyUsed, setOnlyUsed] = useState(!canEdit);
  const [query, setQuery] = useState("");
  const [advanced, setAdvanced] = useState(false);

  const change = (patch: Partial<MafiaConfig>) => onChange({ ...config, ...patch });
  /** Editing a count turns the auto-scaling set into explicit counts for this table. */
  const setCount = (id: string, n: number) => {
    const next = { ...resolveRoles(config, players) };
    if (n > 0) next[id] = n;
    else delete next[id];
    change({ roles: next });
  };
  const setRoleOption = (id: string, key: string, value: string | number | boolean) =>
    change({ roleOptions: { ...config.roleOptions, [id]: { ...(config.roleOptions[id] ?? {}), [key]: value } } });
  const pickSet = (s: SetId) => {
    if (s === "sport") onChange(sportConfig(readMafiaConfig({ ...gameConfig, roles: null }), players));
    else change({ preset: s, roles: null });
  };

  const q = query.trim().toLowerCase();
  const matches = (def: RoleDef) => !q || t(`mafia.role.${def.id}.name`).toLowerCase().includes(q) || t(`mafia.role.${def.id}.short`).toLowerCase().includes(q);
  const tabRoles = rolesOf(tab).filter((def) => matches(def) && (!onlyUsed || (counts[def.id] ?? 0) > 0));
  const tabs = TAB_ORDER.filter((f) => f !== "triad" || canEdit || summary.byFaction.triad > 0);
  const sportMismatch = set === "sport" && summary.remaining !== 0;

  return (
    <section className="mf-root mf-config" aria-labelledby="mf-setup-title">
      <header className="mf-config-head">
        <div className="min-w-0">
          <p className="mf-kicker">{t("mafia.setup.title")}</p>
          <h3 id="mf-setup-title" className="mf-config-title">
            {setName(t, set)}
            {config.roles && set !== "sport" && <span className="mf-config-edited">{t("mafia.setup.presetEdited")}</span>}
          </h3>
          <p className="mf-config-sub">
            {canEdit ? (
              config.roles ? (
                t("mafia.cfg.explicit", { count: players })
              ) : (
                t("mafia.setup.presetAuto", { count: players })
              )
            ) : (
              <span className="inline-flex items-center gap-1">
                <Lock size={12} aria-hidden="true" /> {t("mafia.setup.hostOnly")}
              </span>
            )}
          </p>
        </div>
        {canEdit && config.roles && set !== "sport" && (
          <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => change({ roles: null })}>
            <RotateCcw size={14} aria-hidden="true" /> {t("mafia.setup.reset")}
          </button>
        )}
      </header>

      {canEdit && (
        <div className="mf-sets" role="radiogroup" aria-label={t("mafia.setup.preset")}>
          {SETS.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={set === s} className="mf-set" onClick={() => pickSet(s)}>
              <span className="mf-set-name">
                {setName(t, s)}
                {set === s && <Check size={14} aria-hidden="true" />}
              </span>
              <span className="mf-set-hint">{s === "sport" ? t("mafia.cfg.sportHint") : t(`gx.mafia.hints.${s}`)}</span>
            </button>
          ))}
        </div>
      )}

      <Balance summary={summary} />
      {sportMismatch && canEdit && (
        <div className="mf-issue" data-tone="warn">
          <p>{t("mafia.cfg.sportRefit", { count: players })}</p>
          <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => pickSet("sport")}>
            <RotateCcw size={14} aria-hidden="true" /> {t("mafia.cfg.sportRefitDo", { count: players })}
          </button>
        </div>
      )}
      <SetupIssues summary={summary} />

      <div className="mf-browser">
        <div className="mf-browser-bar">
          <div className="mf-ftabs" role="tablist" aria-label={t("mafia.setup.roles")}>
            {tabs.map((f) => (
              <button key={f} type="button" role="tab" aria-selected={tab === f} data-faction={f} onClick={() => setTab(f)}>
                {f === "triad" ? t("mafia.cfg.special") : t(`mafia.factionShort.${f}`)}
                <b>{summary.byFaction[f]}</b>
              </button>
            ))}
          </div>
          <div className="mf-browser-tools">
            <label className="mf-search">
              <Search size={14} aria-hidden="true" />
              <input type="search" value={query} placeholder={t("mafia.setup.search")} aria-label={t("mafia.setup.search")} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <button type="button" className="mf-btn-quiet" aria-pressed={onlyUsed} onClick={() => setOnlyUsed((v) => !v)}>
              {onlyUsed ? t("mafia.setup.showAll") : t("mafia.setup.showUsed")}
            </button>
          </div>
        </div>
        {tab === "triad" && <p className="mf-browser-note">{t("mafia.cfg.specialNote")}</p>}
        {tabRoles.length === 0 ? (
          <p className="mf-empty mf-browser-empty">{t("mafia.cfg.noRoles")}</p>
        ) : (
          <ul className="mf-rtiles" data-faction={tab}>
            {tabRoles.map((def) => {
              const count = counts[def.id] ?? 0;
              const error = summary.errors.find((e) => e === `too_many:${def.id}` || e === `requires:${def.id}`) ?? null;
              return (
                <Fragment key={def.id}>
                  <RoleTile def={def} count={count} canEdit={canEdit} expanded={open === def.id} error={error} onToggle={() => setOpen((o) => (o === def.id ? null : def.id))} onCount={(n) => setCount(def.id, n)} />
                  {open === def.id && (
                    <RoleDetails def={def} count={count} config={config} canEdit={canEdit} onCount={(n) => setCount(def.id, n)} onOption={(k, v) => setRoleOption(def.id, k, v)} onClose={() => setOpen(null)} />
                  )}
                </Fragment>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mf-advanced">
        <button type="button" className="mf-advanced-toggle" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>
            {t("mafia.setup.rules")}
            <small>{t("mafia.cfg.rulesNote")}</small>
          </span>
          <ChevronDown size={16} aria-hidden="true" className={advanced ? "rotate-180" : ""} />
        </button>
        {advanced && (
          <div className="mf-advanced-body">
            {RULE_GROUPS.map((g) => (
              <fieldset key={g.id} className="mf-rule-group">
                <legend>{t(`mafia.cfg.group.${g.id}`)}</legend>
                <div className="mf-rule-grid">
                  {g.rules.map((r) => (
                    <Field key={r.key} label={t(`mafia.rule.${r.key}`)} id={`mf-rule-${r.key}`}>
                      <select
                        id={`mf-rule-${r.key}`}
                        className="mf-select"
                        disabled={!canEdit}
                        value={String(config.rules[r.key])}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const value = r.values.find((v) => String(v) === raw)!;
                          change({ rules: { ...config.rules, [r.key]: value } });
                        }}
                      >
                        {r.values.map((v) => (
                          <option key={String(v)} value={String(v)}>
                            {ruleValueText(t, r.key, v)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ))}
                </div>
              </fieldset>
            ))}
            <fieldset className="mf-rule-group">
              <legend>
                <Timer size={13} aria-hidden="true" /> {t("mafia.setup.timers")}
              </legend>
              <div className="mf-rule-grid">
                {TIMERS.map((tm) => (
                  <Field key={tm.key} label={t(`mafia.timer.${tm.key}`)} id={`mf-timer-${tm.key}`}>
                    <TimerInput id={`mf-timer-${tm.key}`} value={config.timers[tm.key]} min={tm.min} max={tm.max} disabled={!canEdit} onCommit={(n) => change({ timers: { ...config.timers, [tm.key]: n } })} />
                  </Field>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </div>
    </section>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="mf-field">
      <label htmlFor={id}>{label}</label>
      {children}
    </div>
  );
}

/** A number input that sends its value only when it is finished (blur or Enter), clamped to the server's limits. */
function TimerInput({ id, value, min, max, disabled, onCommit }: { id: string; value: number; min: number; max: number; disabled: boolean; onCommit(n: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft));
    setDraft(null);
    if (!Number.isFinite(n)) return;
    const clamped = Math.min(max, Math.max(min, n));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      id={id}
      className="mf-select font-mono"
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      disabled={disabled}
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}

/** The table's balance at a glance: who sits on which side and how many seats are still open. */
export function Balance({ summary }: { summary: Summary }) {
  const t = useT();
  const over = summary.remaining < 0;
  const filled = summary.remaining === 0;
  const shown = FACTIONS.filter((f) => summary.byFaction[f] > 0);
  return (
    <div className="mf-balance">
      <div className="mf-balance-bar" role="img" aria-label={shown.map((f) => `${t(`mafia.factionShort.${f}`)} ${summary.byFaction[f]}`).join(", ")}>
        {shown.map((f) => (
          <span key={f} data-faction={f} style={{ flexGrow: summary.byFaction[f] }} />
        ))}
        {summary.remaining > 0 && <span data-open="true" style={{ flexGrow: summary.remaining }} />}
      </div>
      <dl className="mf-balance-legend">
        {FACTIONS.map((f) => (
          <div key={f} data-faction={f} data-zero={summary.byFaction[f] === 0 ? "true" : undefined}>
            <dt>{t(`mafia.factionShort.${f}`)}</dt>
            <dd>{summary.byFaction[f]}</dd>
          </div>
        ))}
        <div data-state={filled ? "ok" : "bad"} className="mf-balance-seats">
          <dt>{over ? t("mafia.setup.tooMany") : t("mafia.setup.remaining")}</dt>
          <dd>
            {filled ? <Check size={15} aria-label={t("mafia.setup.ok")} /> : Math.abs(summary.remaining)}
            <span className="mf-balance-of">
              {" "}
              · {summary.selected}/{summary.players}
            </span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** Kept for other screens that show the plain counts. */
export function SetupCounts({ summary }: { summary: Summary }) {
  return <Balance summary={summary} />;
}

export function SetupIssues({ summary, compact }: { summary: Summary; compact?: boolean }) {
  const t = useT();
  const roleName = (id: string) => t(`mafia.role.${id}.name`);
  const errorText = (e: string) => {
    const [kind, id] = e.split(":");
    if (kind === "too_many") return t("mafia.err.too_many", { role: roleName(id!) });
    if (kind === "requires") return t("mafia.err.requires", { role: roleName(id!), roles: (ROLES[id!]?.requires ?? []).map(roleName).join(", ") });
    if (kind === "too_few_roles") return t("mafia.err.too_few_roles", { n: summary.remaining });
    if (kind === "too_many_roles") return t("mafia.err.too_many_roles", { n: -summary.remaining });
    return t(`mafia.err.${kind}`);
  };
  if (!summary.errors.length && !summary.warnings.length) {
    return (
      <p className="mf-issue" data-tone="good">
        <Check size={15} aria-hidden="true" /> {t("mafia.setup.ok")}
      </p>
    );
  }
  return (
    <div className="mf-issues">
      {summary.errors.length > 0 && (
        <div className="mf-issue" data-tone="bad" role="alert">
          <CircleAlert size={15} aria-hidden="true" />
          <div>
            <b>{t("mafia.setup.errorsTitle")}</b>
            <ul>
              {summary.errors.map((e) => (
                <li key={e}>{errorText(e)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {summary.warnings.length > 0 && !compact && (
        <div className="mf-issue" data-tone="warn">
          <AlertTriangle size={15} aria-hidden="true" />
          <div>
            <b>{t("mafia.setup.warningsTitle")}</b>
            <ul>
              {summary.warnings.map((w) => (
                <li key={w}>{t(`mafia.warn.${w}`)}</li>
              ))}
            </ul>
            <p className="mf-issue-note">{t("mafia.setup.warningsNote")}</p>
          </div>
        </div>
      )}
      {summary.warnings.length > 0 && compact && (
        <p className="mf-issue" data-tone="warn">
          <AlertTriangle size={15} aria-hidden="true" /> {t("mafia.cfg.warnCount", { n: summary.warnings.length })}
        </p>
      )}
    </div>
  );
}

function Stepper({ name, count, max, onCount }: { name: string; count: number; max: number; onCount(n: number): void }) {
  const t = useT();
  return (
    <div className="mf-stepper">
      <button type="button" aria-label={t("mafia.setup.remove", { role: name })} disabled={count === 0} onClick={() => onCount(count - 1)}>
        <Minus size={14} aria-hidden="true" />
      </button>
      <output aria-live="polite" aria-label={t("mafia.setup.copies")}>
        {count}
      </output>
      <button type="button" aria-label={t("mafia.setup.add", { role: name })} disabled={count >= max} onClick={() => onCount(count + 1)}>
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function RoleTile({ def, count, canEdit, expanded, error, onToggle, onCount }: { def: RoleDef; count: number; canEdit: boolean; expanded: boolean; error: string | null; onToggle(): void; onCount(n: number): void }) {
  const t = useT();
  const name = t(`mafia.role.${def.id}.name`);
  return (
    <li className="mf-rtile" data-on={count > 0 ? "true" : undefined} data-open={expanded ? "true" : undefined} data-error={error ? "true" : undefined} data-faction={def.faction}>
      <button type="button" className="mf-rtile-main" aria-expanded={expanded} aria-controls={`mf-role-${def.id}`} onClick={onToggle} title={t("mafia.setup.details", { role: name })}>
        <RoleSeal role={def.id} size={40} />
        <span className="mf-rtile-text">
          <span className="mf-rtile-name">
            {name}
            {(def.options?.length ?? 0) > 0 && <SlidersHorizontal size={11} aria-label={t("mafia.setup.options")} className="mf-rtile-opt" />}
          </span>
          <span className="mf-rtile-short">{t(`mafia.role.${def.id}.short`)}</span>
        </span>
      </button>
      {canEdit ? <Stepper name={name} count={count} max={def.maxCopies} onCount={onCount} /> : <output className="mf-rtile-count" aria-label={t("mafia.setup.copies")}>×{count}</output>}
    </li>
  );
}

function RoleDetails({
  def,
  count,
  config,
  canEdit,
  onCount,
  onOption,
  onClose,
}: {
  def: RoleDef;
  count: number;
  config: MafiaConfig;
  canEdit: boolean;
  onCount(n: number): void;
  onOption(key: string, value: string | number | boolean): void;
  onClose(): void;
}) {
  const t = useT();
  const name = t(`mafia.role.${def.id}.name`);
  const options = def.options ?? [];
  const values = { ...Object.fromEntries(options.map((o) => [o.key, o.default])), ...(config.roleOptions[def.id] ?? {}) };
  const detailsId = `mf-role-${def.id}`;
  return (
    <li className="mf-rdetail" id={detailsId} data-faction={def.faction}>
      <div className="mf-rdetail-head">
        <RoleSeal role={def.id} size={64} />
        <div className="min-w-0 flex-1">
          <p className="mf-kicker">{t(`mafia.faction.${def.faction}`)}</p>
          <h4>{name}</h4>
          <p className="mf-rdetail-meta">
            <span>{t("mafia.setup.max", { n: def.maxCopies })}</span>
            {def.requires && <span>{t("mafia.setup.requires", { roles: def.requires.map((r) => t(`mafia.role.${r}.name`)).join(", ") })}</span>}
          </p>
        </div>
        <button type="button" className="mf-icon-btn" aria-label={t("mafia.board.cancel")} onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <p className="mf-rdetail-text">{t(`mafia.role.${def.id}.long`)}</p>
      {canEdit && (
        <div className="mf-rdetail-controls">
          <label className="mf-switch">
            <input type="checkbox" checked={count > 0} onChange={(e) => onCount(e.target.checked ? Math.max(1, count) : 0)} />
            <span className="mf-switch-track" aria-hidden="true" />
            <span>{t("mafia.cfg.inPlay")}</span>
          </label>
          <Stepper name={name} count={count} max={def.maxCopies} onCount={onCount} />
        </div>
      )}
      {options.length > 0 && (
        <div className="mf-rdetail-options">
          <p className="mf-sub">{t("mafia.setup.options")}</p>
          <div className="mf-rule-grid">
            {options.map((o) => (
              <Field key={o.key} label={t(`mafia.opt.${o.key}`)} id={`${detailsId}-${o.key}`}>
                <select
                  id={`${detailsId}-${o.key}`}
                  className="mf-select"
                  disabled={!canEdit}
                  value={String(values[o.key])}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const v = o.kind === "boolean" ? raw === "true" : (o.values.find((x) => String(x) === raw) ?? o.default);
                    onOption(o.key, v);
                  }}
                >
                  {(o.kind === "boolean" ? [true, false] : o.values).map((v) => (
                    <option key={String(v)} value={String(v)}>
                      {optionValueText(t, v)}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}
