const LANGS: Record<string, string> = {
  tr: 'Türkçe', tur: 'Türkçe', en: 'İngilizce', eng: 'İngilizce', de: 'Almanca', ger: 'Almanca', deu: 'Almanca',
  fr: 'Fransızca', fre: 'Fransızca', fra: 'Fransızca', es: 'İspanyolca', spa: 'İspanyolca', ar: 'Arapça', ara: 'Arapça',
  ru: 'Rusça', rus: 'Rusça', it: 'İtalyanca', ita: 'İtalyanca', nl: 'Felemenkçe', dut: 'Felemenkçe', nld: 'Felemenkçe',
  ku: 'Kürtçe', kur: 'Kürtçe', az: 'Azerice', aze: 'Azerice', fa: 'Farsça', per: 'Farsça', fas: 'Farsça',
  ja: 'Japonca', jpn: 'Japonca', ko: 'Korece', kor: 'Korece', zh: 'Çince', chi: 'Çince', zho: 'Çince', pt: 'Portekizce', por: 'Portekizce',
  el: 'Yunanca', gre: 'Yunanca', ell: 'Yunanca', pl: 'Lehçe', pol: 'Lehçe', hi: 'Hintçe', hin: 'Hintçe', sv: 'İsveççe', swe: 'İsveççe',
  ro: 'Rumence', rum: 'Rumence', ron: 'Rumence', bg: 'Bulgarca', bul: 'Bulgarca', hu: 'Macarca', hun: 'Macarca', he: 'İbranice', heb: 'İbranice',
  cs: 'Çekçe', cze: 'Çekçe', ces: 'Çekçe', da: 'Danca', dan: 'Danca', fi: 'Fince', fin: 'Fince', no: 'Norveççe', nor: 'Norveççe', nob: 'Norveççe',
};

export function trackLabel(name: string | undefined, lang: string | undefined, i: number): string {
  // "tr-TR" / "en-US" (IETF) → the language part.
  const l = lang ? LANGS[lang.toLowerCase()] || LANGS[lang.toLowerCase().split('-')[0]] : undefined;
  const n = (name || '').trim();
  if (n && l && !n.toLowerCase().includes(l.toLowerCase())) return `${n} (${l})`;
  return n || l || (lang ? lang.toUpperCase() : `Parça ${i + 1}`);
}
