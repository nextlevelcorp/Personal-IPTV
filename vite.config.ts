import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

// base './' keeps paths relative so the same build works from file:// on the TV
// and from a sub-path on GitHub Pages. Target Chromium 68 = webOS 5 (2020 TVs).
export default defineConfig({
  plugins: [react()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'chrome68',
    cssTarget: 'chrome68',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
  },
});
