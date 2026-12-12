// URL safety helpers (docs/SECURITY.md): only http(s) URLs from playlists and
// providers are used; anything else (javascript:, data:, file:, ...) is dropped.

export function safeHttpUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  if (!s || s.length > 4096) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    if (!u.hostname) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** Removes credentials from a provider URL so it can be shown or logged. */
export function redactUrl(raw: string): string {
  return String(raw)
    // /live|movie|series|timeshift/{user}/{pass}/...
    .replace(/\/(live|movie|series|timeshift)\/[^/]+\/[^/]+\//gi, '/$1/***/***/')
    // ?username=..&password=..
    .replace(/([?&](?:username|password|user|pass|token)=)[^&#]*/gi, '$1***')
    // http://user:pass@host
    .replace(/\/\/[^/@\s]+@/g, '//***@');
}

/** Same as redactUrl for any free text (error messages etc.). */
export function redactText(text: string): string {
  return String(text).replace(/https?:\/\/[^\s"'<>]+/gi, (m) => redactUrl(m));
}
