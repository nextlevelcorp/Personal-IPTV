import { memo, useRef, useState } from 'react';
import { useNearScreen } from '../lib/lazy';

// 2:3 poster with a graceful fallback and an optional watch-progress line.
export const Poster = memo(function Poster({
  src,
  title,
  progress,
}: {
  src?: string;
  title: string;
  progress?: number;
}) {
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const near = useNearScreen(box, !!src);
  const hue = Array.from(title).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <span className="poster" ref={box}>
      {src && !failed && near ? (
        <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="poster-fallback" style={{ background: `linear-gradient(160deg, hsl(${hue},38%,86%), hsl(${(hue + 40) % 360},30%,72%))` }}>
          {title}
        </span>
      )}
      {progress != null && progress > 0 && (
        <span className="poster-progress" aria-hidden>
          <span style={{ transform: `scaleX(${Math.min(1, progress)})` }} />
        </span>
      )}
    </span>
  );
});
