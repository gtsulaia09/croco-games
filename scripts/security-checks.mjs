#!/usr/bin/env node
/**
 * Repository security checks that complement ESLint, Semgrep, Gitleaks and OSV-Scanner:
 *  1. "Trojan Source": no bidirectional-control or invisible characters in source files.
 *  2. Dynamic SQL: SQL passed to D1 helpers must be static. Template interpolation is only
 *     allowed for UPPER_SNAKE_CASE constants that hold static SQL fragments.
 *  3. Secret patterns in tracked source/config (private keys, service accounts, tokens).
 *  4. Frontend env: only allowlisted public VITE_* variables may exist.
 *  5. Built frontend bundle (if present): no server secrets or private key material.
 *  6. CI secret isolation: no secrets in $GITHUB_ENV; jobs holding secrets run no tests/builds.
 * Exits non-zero on any finding.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { basename, join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".wrangler", "coverage", "playwright-report", "test-results"]);
const TEXT_EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".jsonc", ".toml", ".yml", ".yaml", ".md", ".sql", ".html", ".css", ".sh", ".txt", ".svg", ".webmanifest"]);
/** Extensionless or dot files that can hold configuration (and therefore secrets). */
const TEXT_NAMES = new Set([".npmrc", ".dev.vars", "_headers", "_redirects", ".gitleaksignore"]);
const findings = [];
const norm = (p) => relative(ROOT, p).replace(/\\/g, "/");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    // Local agent worktrees are separate checkouts, not part of this tree.
    if (norm(full) === ".claude/worktrees") continue;
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(extname(name)) || TEXT_NAMES.has(name) || name.startsWith(".env") || name.startsWith(".dev.vars")) out.push(full);
  }
  return out;
}

const files = walk(ROOT);

// 1. Trojan Source / invisible characters
const DANGEROUS = /[\u202A-\u202E\u2066-\u2069\u200B-\u200F\u2060-\u2064\uFEFF]/u;
for (const f of files) {
  const text = readFileSync(f, "utf8");
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (DANGEROUS.test(line)) findings.push(`${norm(f)}:${i + 1} contains bidi/invisible control characters (use \\u escapes)`);
  });
}

// 2. Dynamic SQL in the Worker
const SQL_CALL = /\b(?:prepare|one|all|run|stmt)(?:<[^>]*>)?\(\s*(?:[\w.]+,\s*)?`([\s\S]*?)`/g;
for (const f of files.filter((p) => norm(p).startsWith("apps/worker/src/") && p.endsWith(".ts"))) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(SQL_CALL)) {
    for (const expr of m[1].matchAll(/\$\{([^}]*)\}/g)) {
      if (!/^\s*[A-Z][A-Z0-9_]*\s*$/.test(expr[1])) {
        const line = text.slice(0, m.index).split("\n").length;
        findings.push(`${norm(f)}:${line} interpolates "${expr[1].trim()}" into SQL — use bound parameters`);
      }
    }
  }
  // String concatenation into SQL: only UPPER_SNAKE_CASE constants (static fragments) may be joined.
  const CONCAT_CALL = /\b(?:prepare|one|all|run|stmt)(?:<[^>]*>)?\(\s*(?:[\w.]+,\s*)?((?:"[^"]*"|'[^']*'|`[^`]*`|[A-Za-z_][\w.]*)(?:\s*\+\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[A-Za-z_][\w.]*))+)/g;
  for (const m of text.matchAll(CONCAT_CALL)) {
    for (const operand of m[1].split(/\s*\+\s*/)) {
      if (/^["'`]/.test(operand) || /^[A-Z][A-Z0-9_]*$/.test(operand)) continue;
      const line = text.slice(0, m.index).split("\n").length;
      findings.push(`${norm(f)}:${line} concatenates "${operand}" into SQL — use bound parameters`);
    }
  }
}

// 3. Secret patterns
const SECRET_PATTERNS = [
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "private key"],
  [/"type"\s*:\s*"service_account"/, "Google service account JSON"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWS access key"],
  [/\bghp_[A-Za-z0-9]{36}\b/, "GitHub token"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, "Slack token"],
  [/\bsk_live_[A-Za-z0-9]{16,}/, "live API secret"],
  [/\bcf(?:ut|at|k)_[A-Za-z0-9_-]{40,}/, "Cloudflare API token"],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}/, "GitHub fine-grained token"],
  [/\bgh[ousr]_[A-Za-z0-9]{36}\b/, "GitHub OAuth/app token"],
  [/\bGOCSPX-[A-Za-z0-9_-]{20,}/, "Google OAuth client secret"],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, "Google/Firebase API key (keep it out of Git; inject it at build time)"],
  [/"private_key"\s*:\s*"/, "private key in JSON"],
];
for (const f of files) {
  if (norm(f) === "scripts/security-checks.mjs") continue;
  const text = readFileSync(f, "utf8");
  for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) findings.push(`${norm(f)} matches secret pattern: ${label}`);
}
for (const f of files.filter((p) => /\.env(\.|$)/.test(basename(p)) && basename(p) !== ".env.example")) {
  findings.push(`${norm(f)} is an env file and must not be committed`);
}

// 4. Frontend env allowlist (Vite exposes VITE_* to the browser — public values only)
const ALLOWED_VITE = new Set([
  "VITE_API_BASE",
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
  "VITE_TURNSTILE_SITE_KEY",
  "VITE_DEPLOYMENT",
  "VITE_BASE_PATH",
  "VITE_FACEBOOK_LOGIN",
]);
for (const f of files.filter((p) => norm(p).startsWith("apps/web/"))) {
  const text = readFileSync(f, "utf8");
  for (const m of text.matchAll(/\bVITE_[A-Z0-9_]+/g)) if (!ALLOWED_VITE.has(m[0])) findings.push(`${norm(f)} uses non-allowlisted ${m[0]}`);
}

// 5. Built bundle scan
const dist = join(ROOT, "apps/web/dist");
if (existsSync(dist)) {
  const FORBIDDEN_IN_BUNDLE = [/MFA_ENCRYPTION_KEY/, /RECOVERY_CODE_PEPPER/, /IP_HASH_KEY/, /ADMIN_FIREBASE_UID/, /TURNSTILE_SECRET/, /REALTIME_SFU_APP_TOKEN/, /REALTIME_TURN_KEY_TOKEN/, /REALTIME_ANALYTICS_TOKEN/, /-----BEGIN/, /"d"\s*:\s*"[A-Za-z0-9_-]{40,}"/, /\.map$/];
  const assetsDir = join(dist, "assets");
  const maps = existsSync(assetsDir)
    ? readdirSync(assetsDir, { withFileTypes: true }).filter((d) => d.name.endsWith(".map")).map((d) => join(assetsDir, d.name))
    : [];
  for (const f of walk(dist).concat(maps)) {
    if (f.endsWith(".map")) {
      findings.push(`${norm(f)}: source maps must not be published`);
      continue;
    }
    const text = readFileSync(f, "utf8");
    for (const re of FORBIDDEN_IN_BUNDLE) if (re.test(text)) findings.push(`${norm(f)} bundle contains forbidden material (${re})`);
  }
}

// 5b. Shipped browser security headers: the built _headers file (Cloudflare) or the meta CSP
//     (GitHub Pages demo) is what users get, so check the build output itself, not the source.
if (existsSync(dist)) {
  const headersFile = join(dist, "_headers");
  const indexFile = join(dist, "index.html");
  const metaCsp = existsSync(indexFile) ? /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(readFileSync(indexFile, "utf8"))?.[1] : undefined;
  const checkCsp = (where, csp) => {
    const script = /(?:^|;)\s*script-src ([^;]*)/.exec(csp)?.[1] ?? "";
    if (!script) findings.push(`${where}: CSP has no script-src`);
    if (/'unsafe-inline'|'unsafe-eval'|(?:^|\s)\*(?:\s|$)|(?:^|\s)(?:https?:|data:|blob:)(?:\s|$)/.test(script)) findings.push(`${where}: script-src allows inline/eval/wildcard sources`);
    if (!/object-src 'none'/.test(csp)) findings.push(`${where}: CSP must set object-src 'none'`);
    if (!/base-uri 'self'/.test(csp)) findings.push(`${where}: CSP must set base-uri 'self'`);
  };
  if (existsSync(headersFile)) {
    const h = readFileSync(headersFile, "utf8");
    const csp = /Content-Security-Policy: (.*)/.exec(h)?.[1] ?? "";
    if (!csp) findings.push("apps/web/dist/_headers: no Content-Security-Policy");
    else {
      checkCsp("apps/web/dist/_headers", csp);
      if (!/frame-ancestors 'none'/.test(csp)) findings.push("apps/web/dist/_headers: CSP must set frame-ancestors 'none'");
    }
    const hsts = /Strict-Transport-Security: max-age=(\d+)/.exec(h);
    if (!hsts || Number(hsts[1]) < 31536000) findings.push("apps/web/dist/_headers: HSTS max-age must be at least one year");
    if (!/X-Frame-Options: DENY/.test(h)) findings.push("apps/web/dist/_headers: X-Frame-Options must be DENY");
    if (!/X-Content-Type-Options: nosniff/.test(h)) findings.push("apps/web/dist/_headers: X-Content-Type-Options must be nosniff");
  } else if (metaCsp) {
    checkCsp("apps/web/dist/index.html (meta CSP)", metaCsp);
  } else {
    findings.push("apps/web/dist: neither a _headers file nor a meta CSP was built");
  }
}

// 6. CI secret isolation: deploy secrets must never be reachable by dependency code.
//    a) Nothing but public VITE_* values may be written to $GITHUB_ENV: whatever goes there is
//       inherited by every later step of the job (install scripts, tests, build plugins).
//    b) A job that references secrets (other than GITHUB_TOKEN) must not run the project's
//       tests, lint or builds; those belong in a separate job without secrets.
const workflowDir = join(ROOT, ".github/workflows");
const ciFiles = [
  ...(existsSync(workflowDir) ? readdirSync(workflowDir).filter((n) => /\.ya?ml$/.test(n)).map((n) => join(workflowDir, n)) : []),
  ...readdirSync(join(ROOT, "scripts")).filter((n) => n.endsWith(".sh")).map((n) => join(ROOT, "scripts", n)),
];
const SECRET_REF = /\bsecrets\.(?!GITHUB_TOKEN\b)[A-Za-z_]|\bsecrets:\s*inherit\b/;
const RUNS_PROJECT_CODE = /\bpnpm\s+(?:-r\b|(?:run\s+)?(?:ci|test|lint|typecheck|e2e|sbom|build(?::[\w-]+)?)\b|--filter\b.*\b(?:test|lint|typecheck|e2e|build|exec)\b|exec\s+(?:vitest|vite|eslint|playwright|tsc)\b)/;
for (const f of ciFiles) {
  const lines = readFileSync(f, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.trim().startsWith("#") || !/>>\s*"?\$\{?GITHUB_ENV\b/.test(line)) return;
    const names = [...line.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)=/g)].map((m) => m[1]);
    if (!names.length || names.some((n) => !n.startsWith("VITE_"))) {
      findings.push(`${norm(f)}:${i + 1} writes to $GITHUB_ENV (only public VITE_* values may; pass secrets as step-level env)`);
    }
  });
  if (!/\.ya?ml$/.test(f)) continue;
  // Split the workflow into jobs: two-space-indented keys under the top-level `jobs:` block.
  const jobs = [];
  let inJobs = false;
  lines.forEach((line, i) => {
    if (/^jobs:\s*$/.test(line)) return void (inJobs = true);
    if (/^\S/.test(line) && !line.startsWith("#")) inJobs = false;
    if (!inJobs) return;
    const header = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (header) jobs.push({ name: header[1], line: i + 1, body: [] });
    else if (jobs.length && !line.trim().startsWith("#")) jobs[jobs.length - 1].body.push(line);
  });
  for (const job of jobs) {
    if (!job.body.some((l) => SECRET_REF.test(l))) continue;
    const offending = job.body.find((l) => RUNS_PROJECT_CODE.test(l));
    if (offending) {
      findings.push(`${norm(f)}:${job.line} job "${job.name}" holds secrets and also runs project code ("${offending.trim()}"); move tests/builds to a job without secrets`);
    }
  }
}

if (findings.length) {
  console.error(`Security checks failed (${findings.length}):\n - ${findings.join("\n - ")}`);
  process.exit(1);
}
console.log(`Security checks passed (${files.length} files scanned).`);
