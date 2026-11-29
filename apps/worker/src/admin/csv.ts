/**
 * RFC 4180 CSV with spreadsheet-formula protection: a cell that starts with = + - @ (or a tab /
 * carriage return) is prefixed with an apostrophe so Excel / Sheets never evaluate player-chosen
 * text (usernames) as a formula.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Array<Array<string | number | null | undefined>>): string {
  // BOM so Excel opens UTF-8 (Georgian names) correctly.
  return `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
