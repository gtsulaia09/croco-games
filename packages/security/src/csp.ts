/**
 * Content-Security-Policy of the web app. Kept free of runtime dependencies and of TypeScript-only
 * syntax (no parameter properties, enums or namespaces): `apps/web/vite.config.ts` imports it
 * through Node's type stripping when the config is loaded.
 */

export interface SpaCspOptions {
  /** API base URL (REST + its WebSocket origin); absent when the build talks to no API (offline demo). */
  apiBase?: string | undefined;
  /** Firebase Auth domain (sign-in popup frame + Google's API loader); absent when sign-in is off. */
  firebaseAuthDomain?: string | undefined;
  /** Cloudflare Turnstile widget (script + frame). */
  turnstile: boolean;
  /** Cloudflare Web Analytics beacon: only where Cloudflare serves the site, never on GitHub Pages. */
  cloudflareAnalytics: boolean;
  /**
   * How the policy reaches the browser: an HTTP header (Cloudflare Pages `_headers`) or a
   * `<meta>` tag (GitHub Pages cannot set headers). `frame-ancestors` only works in a header.
   */
  delivery: "header" | "meta";
}

/**
 * Content-Security-Policy for the SPA (the single source for `apps/web/vite.config.ts`). No
 * 'unsafe-inline' scripts, no 'unsafe-eval'.
 */
export function spaContentSecurityPolicy(opts: SpaCspOptions): string {
  const api = opts.apiBase ? new URL(opts.apiBase) : null;
  const scriptSrc = ["'self'"];
  const frameSrc: string[] = [];
  const connect = ["'self'"];
  if (api) connect.push(api.origin, `${api.protocol === "https:" ? "wss:" : "ws:"}//${api.host}`);
  if (opts.firebaseAuthDomain) {
    scriptSrc.push("https://apis.google.com");
    frameSrc.push(`https://${opts.firebaseAuthDomain}`);
    connect.push("https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", "https://www.googleapis.com");
  }
  if (opts.turnstile) {
    scriptSrc.push("https://challenges.cloudflare.com");
    frameSrc.push("https://challenges.cloudflare.com");
  }
  if (opts.cloudflareAnalytics) {
    scriptSrc.push("https://static.cloudflareinsights.com");
    connect.push("https://cloudflareinsights.com");
  }
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${frameSrc.length ? frameSrc.join(" ") : "'none'"}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(opts.delivery === "header" ? ["frame-ancestors 'none'"] : []),
    "upgrade-insecure-requests",
  ].join("; ");
}
