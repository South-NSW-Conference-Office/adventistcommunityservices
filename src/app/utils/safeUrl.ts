const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * Gives back a URL from data only when following it opens a web page, an email,
 * a call or a path on this site; otherwise undefined, so the page shows no link.
 * A service website stored as "javascript:..." became a link that ran the stored
 * script on a visitor's click (OWASP review, 2026-12-14).
 */
export function safeUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    // The browser parses an href the same way. A relative value takes the page's
    // own http(s) scheme, so any https base gives the same answer.
    return SAFE_SCHEMES.has(new URL(value, 'https://base.invalid').protocol) ? value : undefined;
  } catch {
    return undefined;
  }
}
