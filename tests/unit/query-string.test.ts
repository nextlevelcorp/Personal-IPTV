import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { api, queryString } from '../../src/providers/xtream';

describe('queryString', () => {
  it('builds the Xtream login URL without URLSearchParams', () => {
    expect(api({ server: 'http://a.xyz:8080', username: 'bob', password: 'p w&1' })).toBe(
      'http://a.xyz:8080/player_api.php?username=bob&password=p%20w%261',
    );
    expect(queryString({ action: 'get_live_streams' })).toBe('action=get_live_streams');
  });

  it('no source passes an object to URLSearchParams (Chromium 53 on the TV turns it into "[object Object]")', () => {
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && /new URLSearchParams\(\s*\{/.test(readFileSync(p, 'utf8'))) bad.push(p);
      }
    };
    walk(join(__dirname, '../../src'));
    expect(bad).toEqual([]);
  });
});
