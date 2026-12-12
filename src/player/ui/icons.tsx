// Small inline icons (no icon font, no network).
const P = (d: string) => <path fill="currentColor" d={d} />;

export const PlayIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z')}</svg>;
export const PauseIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M7 5h3v14H7zM14 5h3v14h-3z')}</svg>;
export const StopIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M7 7h10v10H7z')}</svg>;
export const BackIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M15.4 4.6a1 1 0 0 1 0 1.4L9.4 12l6 6a1 1 0 1 1-1.4 1.4l-6.7-6.7a1 1 0 0 1 0-1.4L14 4.6a1 1 0 0 1 1.4 0Z')}</svg>;
export const UpIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M12 7.6 5.7 14a1 1 0 0 0 1.4 1.4L12 10.4l4.9 5a1 1 0 0 0 1.4-1.4L12 7.6Z')}</svg>;
export const DownIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M12 16.4 18.3 10a1 1 0 0 0-1.4-1.4L12 13.6l-4.9-5A1 1 0 0 0 5.7 10l6.3 6.4Z')}</svg>;
export const PrevIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M6 5h2v14H6zM9.5 12 19 5.5v13z')}</svg>;
export const NextIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M16 5h2v14h-2zM14.5 12 5 18.5v-13z')}</svg>;
export const GearIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    {P('M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6h-3.9l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L4.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h3.9l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z')}
  </svg>
);
export const StarIcon = ({ on }: { on?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" />
  </svg>
);
export const GuideIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M4 5h16v2H4zM4 11h16v2H4zM4 17h10v2H4z')}</svg>;
export const PipIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M3 5h18v14H3zm2 2v10h14V7zm6 4h7v5h-7z')}</svg>;
export const FullIcon = () => <svg viewBox="0 0 24 24" aria-hidden>{P('M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z')}</svg>;

export function SkipIcon({ back, sec }: { back?: boolean; sec: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <g style={back ? undefined : { transform: 'scaleX(-1)', transformOrigin: '12px 12px' }}>
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
        <path fill="currentColor" d="M4 3.5v5h5z" />
      </g>
      <text x="12" y="15.2" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="currentColor">{sec}</text>
    </svg>
  );
}
