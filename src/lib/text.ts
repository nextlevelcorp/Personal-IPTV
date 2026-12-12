// Turkish-aware text matching for search: "şahin" finds "SAHIN", "istanbul" finds "İSTANBUL".

const MAP: Record<string, string> = { ı: 'i', ş: 's', ğ: 'g', ü: 'u', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };

// No \p{…} classes: webOS 4.x (Chromium 53) cannot parse them.
export const NON_WORD = /[^0-9a-z\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff\u0600-\u06ff]+/g;

export function normalize(s: string): string {
  return s
    .replace(/[İI]/g, (c) => (c === 'İ' ? 'i' : 'ı'))
    .toLowerCase()
    .replace(/[ıişğüöçâîû]/g, (c) => MAP[c] || c)
    .replace(NON_WORD, ' ')
    .trim();
}

/** Every word of the query must start a word, or appear inside, the text. */
export function matches(textNorm: string, queryNorm: string): boolean {
  if (!queryNorm) return false;
  const words = queryNorm.split(' ');
  for (const w of words) if (textNorm.indexOf(w) < 0) return false;
  return true;
}

/** Lower is better: exact start beats a word start beats inside. */
export function rank(textNorm: string, queryNorm: string): number {
  if (textNorm.indexOf(queryNorm) === 0) return 0;
  if (textNorm.indexOf(' ' + queryNorm) >= 0) return 1;
  return 2;
}
