import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { Declaration } from 'postcss';
import pkg from './package.json' with { type: 'json' };

// Two builds from one code base:
// - default (GitHub Pages, iPhone, browsers): modern ES modules.
// - `--mode tv` (LG .ipk): one classic script for webOS 4.x and newer.
//   webOS 4.x (2018-2019 TVs such as the SM8000) runs Chromium 53, which has no
//   ES modules, no CSS grid, no pointer events and no CSS env().
// base './' keeps paths relative so the build works from file:// on the TV.

/** Chromium 53 drops a whole declaration that uses env(); put a 0px copy before it. */
const envFallback = {
  postcssPlugin: 'env-fallback',
  Declaration(decl: Declaration) {
    if (!decl.value.includes('env(')) return;
    const prev = decl.prev();
    const fallback = decl.value.replace(/env\([^()]*\)/g, '0px');
    if (prev && prev.type === 'decl' && prev.prop === decl.prop && prev.value === fallback) return;
    decl.cloneBefore({ value: fallback });
  },
};

/** The TV build is a classic deferred script: no type="module", no modulepreload. */
function classicScript(): Plugin {
  return {
    name: 'classic-script',
    apply: 'build',
    transformIndexHtml(html) {
      return html
        // webOS loads the app from file://. Older Chromium builds may not count file:// as 'self';
        // naming the scheme keeps the browser from blocking our own script and CSS.
        .replace(/(default-src|script-src|style-src) 'self'/g, "$1 'self' file:")
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
        .replace(/<link rel="modulepreload"[^>]*>/g, '')
        .replace(/ crossorigin(?=[ >])/g, '');
    },
  };
}

export default defineConfig(({ mode }) => {
  const tv = mode === 'tv';
  return {
    plugins: tv ? [react(), classicScript()] : [react()],
    base: './',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    css: { postcss: { plugins: [envFallback] } },
    build: {
      target: tv ? 'chrome53' : 'chrome68',
      cssTarget: tv ? 'chrome53' : 'chrome68',
      outDir: tv ? 'dist-tv' : mode === 'gateway' ? 'dist-gateway' : 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 700,
      modulePreload: tv ? false : undefined,
      // A real stylesheet instead of CSS injected by script.
      cssCodeSplit: !tv,
      rollupOptions: tv ? { output: { format: 'iife', inlineDynamicImports: true } } : undefined,
    },
  };
});
