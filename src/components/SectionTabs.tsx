export type Section = 'live' | 'movies' | 'series';

const LABELS: Record<Section, string> = { live: 'Canlı TV', movies: 'Filmler', series: 'Diziler' };

export function SectionTabs({ value, onChange }: { value: Section; onChange: (s: Section) => void }) {
  return (
    <div className="section-tabs" role="tablist" aria-label="Bölümler">
      {(Object.keys(LABELS) as Section[]).map((s) => (
        <button
          key={s}
          role="tab"
          data-nav
          data-section={s}
          aria-selected={s === value}
          className={s === value ? 'selected' : undefined}
          onClick={() => onChange(s)}
        >
          {LABELS[s]}
        </button>
      ))}
    </div>
  );
}
