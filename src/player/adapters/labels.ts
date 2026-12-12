const LANGS: Record<string, string> = {
  tr: 'Türkçe', tur: 'Türkçe', en: 'İngilizce', eng: 'İngilizce', de: 'Almanca', ger: 'Almanca', deu: 'Almanca',
  fr: 'Fransızca', fre: 'Fransızca', fra: 'Fransızca', es: 'İspanyolca', spa: 'İspanyolca', ar: 'Arapça', ara: 'Arapça',
  ru: 'Rusça', rus: 'Rusça', it: 'İtalyanca', ita: 'İtalyanca', nl: 'Felemenkçe', dut: 'Felemenkçe', nld: 'Felemenkçe',
  ku: 'Kürtçe', kur: 'Kürtçe', az: 'Azerice', aze: 'Azerice', fa: 'Farsça', per: 'Farsça', fas: 'Farsça',
};

export function trackLabel(name: string | undefined, lang: string | undefined, i: number): string {
  const l = lang ? LANGS[lang.toLowerCase()] : undefined;
  const n = (name || '').trim();
  if (n && l && !n.toLowerCase().includes(l.toLowerCase())) return `${n} (${l})`;
  return n || l || (lang ? lang.toUpperCase() : `Parça ${i + 1}`);
}
