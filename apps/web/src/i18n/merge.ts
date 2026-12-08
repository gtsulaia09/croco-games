/** A partial dictionary tree: nested objects whose leaves are strings. */
export interface DictionaryFragment {
  [key: string]: string | DictionaryFragment;
}

/** English and Georgian text owned by one game (or one platform area). Both trees must have the same keys. */
export interface FragmentPair {
  en: DictionaryFragment;
  ka: DictionaryFragment;
}

/** Deep-merges `source` into `target` in place. */
export function mergeInto(target: Record<string, unknown>, source: DictionaryFragment): void {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key];
    if (typeof value === "string") target[key] = value;
    else if (current && typeof current === "object") mergeInto(current as Record<string, unknown>, value);
    else {
      const node: Record<string, unknown> = {};
      mergeInto(node, value);
      target[key] = node;
    }
  }
}

/**
 * Deep-merges fragments over a base dictionary without mutating it. A fragment may add keys
 * anywhere (e.g. `opt.royalBura`, `errors.var_too_early`) and may replace a base text.
 */
export function mergeDictionaries<T>(base: T, fragments: readonly DictionaryFragment[]): T {
  const out = structuredClone(base) as Record<string, unknown>;
  for (const f of fragments) mergeInto(out, f);
  return out as T;
}
