// Small inline icons for the menus (no icon font, no network).

export const StarIcon = ({ on }: { on?: boolean }) => (
  <svg className="i-star" viewBox="0 0 24 24" aria-hidden>
    <path fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"
      d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" />
  </svg>
);

export const LockIcon = () => (
  <svg className="i-lock" viewBox="0 0 24 24" aria-label="Kilitli">
    <path fill="currentColor" d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Zm2 0h6V8a3 3 0 0 0-6 0Z" />
  </svg>
);

export const ChevronIcon = () => (
  <svg className="i-chev" viewBox="0 0 24 24" aria-hidden>
    <path fill="currentColor" d="M8.6 4.6a1 1 0 0 1 1.4 0l6.7 6.7a1 1 0 0 1 0 1.4L10 19.4A1 1 0 0 1 8.6 18l6-6-6-6a1 1 0 0 1 0-1.4Z" />
  </svg>
);
