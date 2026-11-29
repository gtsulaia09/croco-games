/** Declarative per-game room options. Values are validated again by the engine schema on the server. */
export type OptionSpec =
  | { key: string; kind: "select"; options: Array<string | number>; default: string | number; labels?: Record<string, string>; hints?: boolean }
  | { key: string; kind: "number"; min: number; max: number; step?: number; default: number }
  | { key: string; kind: "boolean"; default: boolean };

export function withDefault(specs: OptionSpec[], key: string, value: string): OptionSpec[] {
  return specs.map((o) => (o.key === key && o.kind === "select" ? { ...o, default: value } : o));
}
