import { create } from "zustand";
import { en, type Dictionary } from "./en";
import { ka } from "./ka";
import { mergeInto, type FragmentPair } from "./merge";

export type Locale = "ka" | "en";
const DICTS: Record<Locale, Dictionary> = { ka, en };

function initialLocale(): Locale {
  try {
    const stored = localStorage.getItem("corpo.locale"); // non-sensitive UI preference only
    if (stored === "en" || stored === "ka") return stored;
  } catch {
    /* storage unavailable */
  }
  return "ka";
}

interface LocaleState {
  locale: Locale;
  /** Bumped when a lazily loaded text fragment is added, so translated views re-render. */
  textVersion: number;
  setLocale(l: Locale): void;
}

export const useLocale = create<LocaleState>((set) => ({
  locale: initialLocale(),
  textVersion: 0,
  setLocale(locale) {
    try {
      localStorage.setItem("corpo.locale", locale);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = locale;
    set({ locale });
  },
}));

const registered = new Set<FragmentPair>();

/**
 * Adds text that ships with a lazily loaded screen (e.g. the Mafia game) to both dictionaries, so it
 * stays out of the first page's bundle. Safe to call more than once.
 */
export function registerText(pair: FragmentPair): void {
  if (registered.has(pair)) return;
  registered.add(pair);
  mergeInto(en as unknown as Record<string, unknown>, pair.en);
  mergeInto(ka as unknown as Record<string, unknown>, pair.ka);
  useLocale.setState((s) => ({ textVersion: s.textVersion + 1 }));
}

function lookup(dict: Dictionary, key: string): string | null {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) node = (node as Record<string, unknown>)[part];
    else return null;
  }
  return typeof node === "string" ? node : null;
}

export type TFunction = (key: string, params?: Record<string, string | number>) => string;

export function translate(locale: Locale, key: string, params?: Record<string, string | number>): string {
  const template = lookup(DICTS[locale], key) ?? lookup(en, key) ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (name in params ? String(params[name]) : `{${name}}`));
}

/** First key of `keys` that has a text (in the locale or English), e.g. a game-specific key before a generic one. */
export function firstKey(keys: readonly string[]): string {
  return keys.find((k) => lookup(en, k) !== null) ?? keys[keys.length - 1]!;
}

/**
 * Label of a room option: a game may override the generic `opt.<key>` / `opt.values.<v>` /
 * `opt.hints.<v>` texts with `gx.<game>.opt.<key>` / `gx.<game>.values.<v>` / `gx.<game>.hints.<v>`.
 */
export function optionKey(game: string, kind: "label" | "value" | "hint", name: string): string {
  const generic = kind === "label" ? `opt.${name}` : kind === "value" ? `opt.values.${name}` : `opt.hints.${name}`;
  const scoped = kind === "label" ? `gx.${game}.opt.${name}` : kind === "value" ? `gx.${game}.values.${name}` : `gx.${game}.hints.${name}`;
  return firstKey([scoped, generic]);
}

export function useT(): TFunction {
  const locale = useLocale((s) => s.locale);
  useLocale((s) => s.textVersion);
  return (key, params) => translate(locale, key, params);
}
