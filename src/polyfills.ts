// Small polyfills for LG webOS 4.x TVs (2018-2019, Chromium 53), e.g. the
// SM8000 series. Syntax is lowered by the build (target chrome53); these fill
// in the few runtime APIs the app and React use that Chromium 53 lacks.
/* eslint-disable @typescript-eslint/no-explicit-any */

const g: any = typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : window;
if (!g.globalThis) g.globalThis = g;

const O: any = Object;
if (!O.values) O.values = (o: any) => Object.keys(o).map((k) => o[k]);
if (!O.entries) O.entries = (o: any) => Object.keys(o).map((k) => [k, o[k]]);
if (!O.fromEntries) {
  O.fromEntries = (it: Iterable<[PropertyKey, unknown]>) => {
    const out: any = {};
    for (const [k, v] of Array.from(it)) out[k] = v;
    return out;
  };
}

const S: any = String.prototype;
function pad(this: string, len: number, fill: string | undefined, start: boolean) {
  const s = String(this);
  const f = fill === undefined ? ' ' : String(fill);
  if (s.length >= len || !f) return s;
  let p = '';
  while (p.length < len - s.length) p += f;
  p = p.slice(0, len - s.length);
  return start ? p + s : s + p;
}
if (!S.padStart) S.padStart = function (this: string, l: number, f?: string) { return pad.call(this, l, f, true); };
if (!S.padEnd) S.padEnd = function (this: string, l: number, f?: string) { return pad.call(this, l, f, false); };

const A: any = Array.prototype;
if (!A.flat) {
  A.flat = function (this: unknown[], depth = 1): unknown[] {
    return depth > 0
      ? this.reduce<unknown[]>((acc, v) => acc.concat(Array.isArray(v) ? (A.flat as any).call(v, depth - 1) : v), [])
      : this.slice();
  };
}

if (!A.flatMap) {
  A.flatMap = function (this: unknown[], fn: (v: unknown, i: number, a: unknown[]) => unknown, thisArg?: unknown) {
    return (A.flat as any).call(this.map(fn, thisArg), 1);
  };
}

const PC: any = Promise;
if (!PC.allSettled) {
  PC.allSettled = (items: Iterable<unknown>) =>
    Promise.all(
      Array.from(items).map((x) =>
        Promise.resolve(x).then(
          (value) => ({ status: 'fulfilled', value }),
          (reason) => ({ status: 'rejected', reason }),
        ),
      ),
    );
}

const P: any = Promise.prototype;
if (!P.finally) {
  P.finally = function (this: Promise<unknown>, fn: () => unknown) {
    return this.then(
      (v) => Promise.resolve(fn()).then(() => v),
      (e) => Promise.resolve(fn()).then(() => { throw e; }),
    );
  };
}

if (typeof g.queueMicrotask !== 'function') {
  g.queueMicrotask = (cb: () => void) => {
    Promise.resolve().then(cb).catch((e) => setTimeout(() => { throw e; }));
  };
}

export {};
