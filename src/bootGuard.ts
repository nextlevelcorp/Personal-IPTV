// Runs before anything else. If the app fails while starting (e.g. an API an
// older TV browser lacks), show the reason on screen instead of a black screen,
// so it can be read off the TV. Messages never contain addresses or passwords.

function show(msg: string) {
  const root = document.getElementById('root');
  if (!root || root.getAttribute('data-started') === '1') return;
  // Only replace the start placeholder or an empty page, never a working screen.
  const first = root.firstElementChild;
  if (first && first.textContent !== 'Personal TV açılıyor…' && first.getAttribute('data-boot-error') !== '1') return;
  const safe = String(msg || 'Bilinmeyen hata')
    .replace(/[a-z]+:\/\/[^\s'")]+/gi, '[adres]')
    .slice(0, 400);
  root.innerHTML = '';
  const box = document.createElement('div');
  box.setAttribute('data-boot-error', '1');
  box.setAttribute('style', 'max-width:1100px;margin:18vh auto 0;padding:40px;border-radius:24px;background:#fff;color:#1d1d1f;font:26px/1.4 sans-serif;text-align:left');
  const h = document.createElement('p');
  h.setAttribute('style', 'font-weight:700;font-size:32px;margin:0 0 16px');
  h.textContent = 'Personal TV başlatılamadı';
  const p = document.createElement('p');
  p.setAttribute('style', 'margin:0 0 16px;color:#6e6e73');
  p.textContent = 'Bu ekranın fotoğrafını çekip gönderirsen sorunu buradan bulabiliriz.';
  const pre = document.createElement('pre');
  pre.setAttribute('style', 'white-space:pre-wrap;font:22px monospace;background:#f5f5f7;padding:16px;border-radius:12px;margin:0');
  pre.textContent = safe + '\n' + navigator.userAgent;
  box.appendChild(h);
  box.appendChild(p);
  box.appendChild(pre);
  root.appendChild(box);
}

window.addEventListener('error', (e) => show((e.error && e.error.stack) || e.message));
window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
  const r = e.reason as Error | undefined;
  show((r && (r.stack || r.message)) || String(r));
});

export function markStarted() {
  // Called after the first render: later errors are handled by the app itself.
  window.setTimeout(() => document.getElementById('root')?.setAttribute('data-started', '1'), 3000);
}
