import { useId, useState, type ReactNode } from "react";
import { ChevronDown, Play } from "lucide-react";
import "./rulesSheet.css";

/**
 * The pre-game table rules sheet shared by Joker and Bura: a short title, rows of rules
 * (name left, choice right; stacked on phones), rarely changed rules folded under "More rules",
 * and one Start button. Styles live in rulesSheet.css.
 */
export function RulesSheet({ title, text, startLabel, onStart, children }: { title: string; text: string; startLabel: string; onStart(): void; children: ReactNode }) {
  const id = useId();
  return (
    <form
      className="rsheet fade-in"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <header className="rsheet-head">
        <h2 id={`${id}-title`}>{title}</h2>
        <p>{text}</p>
      </header>
      {children}
      <button type="submit" className="btn-primary btn-lg rsheet-start">
        <Play size={14} className="fill-current" aria-hidden="true" /> {startLabel}
      </button>
    </form>
  );
}

/** A group of rule rows. */
export function RuleList({ children }: { children: ReactNode }) {
  return <div className="rsheet-list">{children}</div>;
}

/** One rule: its name on the left, a segmented radio group on the right. */
export function RuleChoice<T extends string>({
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
    <div className="rsheet-row">
      <span className="rsheet-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="rsheet-seg" role="radiogroup" aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} data-count={options.length}>
        {options.map((v) => (
          <label key={v} className="rsheet-opt" data-checked={v === value ? "true" : "false"}>
            <input type="radio" name={name} value={v} checked={v === value} onChange={() => onChange(v)} />
            <span>{optionLabel(v)}</span>
          </label>
        ))}
      </div>
      {hint && (
        <p className="rsheet-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** An on/off rule: its name (and an optional short note) on the left, a switch on the right. */
export function RuleSwitch({ name, label, hint, checked, onChange }: { name: string; label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  const id = useId();
  return (
    <label className="rsheet-row rsheet-switchrow">
      <span className="rsheet-switchtext">
        <span className="rsheet-label" id={`${id}-label`}>
          {label}
        </span>
        {hint && (
          <span className="rsheet-note" id={`${id}-hint`}>
            {hint}
          </span>
        )}
      </span>
      <input type="checkbox" role="switch" className="rsheet-switch" name={name} checked={checked} aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/**
 * Rarely changed rules. Starts open when one of them is already changed (e.g. from a link) so
 * nothing is set out of sight; while closed, the summary says what is set.
 */
export function MoreRules({ label, summary, changed, children }: { label: string; summary: string; changed: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(changed);
  return (
    <details className="rsheet-more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{label}</span>
        {!open && <span className="rsheet-more-now">{summary}</span>}
        <ChevronDown size={16} className="rsheet-chevron" aria-hidden="true" />
      </summary>
      <RuleList>{children}</RuleList>
    </details>
  );
}
