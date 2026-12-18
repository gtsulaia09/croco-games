/**
 * Light / dark mode. With nothing stored the site follows the system setting (the CSS reads
 * prefers-color-scheme); a choice made with the header toggle is stored and set as
 * <html data-theme>, which the CSS tokens read. Game tables stay dark either way.
 */
export type Theme = "light" | "dark";

const KEY = "corpo:theme";

export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

export function effectiveTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme(theme: Theme | null): void {
  const root = document.documentElement;
  if (theme) root.dataset.theme = theme;
  else delete root.dataset.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", effectiveTheme() === "light" ? "#f6f6f3" : "#16181b");
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // No storage: the choice lasts for this page only.
  }
  applyTheme(theme);
}
