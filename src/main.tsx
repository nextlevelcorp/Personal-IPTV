import { markStarted } from './bootGuard';
import './polyfills';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installSpatialNav } from './lib/spatialNav';
import { isTouch, isWebOS } from './lib/platform';
import './styles.css';

// `?tv=1` shows the TV layout and focus style in a desktop browser (for testing).
const tvPreview = new URLSearchParams(location.search).has('tv');
document.documentElement.classList.add(isWebOS || tvPreview ? 'is-tv' : isTouch ? 'is-touch' : 'is-desktop');
installSpatialNav();
try {
  createRoot(document.getElementById('root')!).render(<App />);
  markStarted();
} catch (e) {
  // bootGuard shows it
  window.setTimeout(() => { throw e; });
}
