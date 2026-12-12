// Builds the LG webOS installer (.ipk) from dist-tv/ (vite --mode tv) + webos/service.
// Usage: npm run package:webos   ->  build/com.personaliptv.app_<version>_all.ipk
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const dist = join(root, 'dist-tv');
const out = join(root, 'build');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist-tv/ is missing. Run "npm run build:tv" first.');
  process.exit(1);
}

// webOS 4.x runs Chromium 53: a regex it cannot parse breaks the whole app at
// run time, and esbuild only turns such literals into RegExp() calls. Refuse them.
for (const f of readdirSync(join(dist, 'assets')).filter((n) => n.endsWith('.js'))) {
  const js = readFileSync(join(dist, 'assets', f), 'utf8');
  const bad = ['\\p{', '\\P{', '(?<'].filter((t) => js.indexOf(t) >= 0);
  if (bad.length) {
    console.error(`dist-tv/assets/${f}: regex syntax that Chromium 53 cannot parse: ${bad.join(' ')}`);
    process.exit(1);
  }
}

// appinfo.json with the version from package.json
const info = JSON.parse(readFileSync(join(root, 'webos', 'appinfo.json'), 'utf8'));
info.version = pkg.version;
writeFileSync(join(dist, 'appinfo.json'), JSON.stringify(info, null, 2));

// keep the service version in step too
const svcPkgPath = join(root, 'webos', 'service', 'package.json');
const svcPkg = JSON.parse(readFileSync(svcPkgPath, 'utf8'));
svcPkg.version = pkg.version;
writeFileSync(svcPkgPath, JSON.stringify(svcPkg, null, 2) + '\n');

for (const f of ['icon.png', 'largeIcon.png']) {
  if (!existsSync(join(dist, f))) copyFileSync(join(root, 'public', f), join(dist, f));
}

mkdirSync(out, { recursive: true });
const ares = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'ares-package.cmd' : 'ares-package');
execFileSync(ares, ['--no-minify', '-o', out, dist, join(root, 'webos', 'service')], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
console.log(`\nReady: build/${info.id}_${pkg.version}_all.ipk`);
