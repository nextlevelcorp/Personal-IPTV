import { describe, expect, it } from 'vitest';
import { normalizeServer } from '../../src/providers/xtream';
import { explainFailure } from '../../src/lib/net';

describe('normalizeServer', () => {
  it('adds http and keeps the port', () => {
    expect(normalizeServer(' sunucu.ornek.com:8080/ ')).toBe('http://sunucu.ornek.com:8080');
  });
  it('drops a pasted API file and query', () => {
    expect(normalizeServer('http://a.example/player_api.php?username=x&password=y')).toBe('http://a.example');
  });
  it('keeps a panel sub-folder', () => {
    expect(normalizeServer('http://a.example/panel/')).toBe('http://a.example/panel');
    expect(normalizeServer('http://a.example/panel/get.php?u=1')).toBe('http://a.example/panel');
  });
});

describe('explainFailure', () => {
  it('explains TV service errors with a code', () => {
    expect(explainFailure(502, 'PTV-SVC DNS ENOTFOUND')).toContain('[kod: DNS-ENOTFOUND]');
    expect(explainFailure(502, 'PTV-SVC Network ECONNREFUSED')).toContain('port');
    expect(explainFailure(502, 'PTV-SVC Upstream timeout')).toContain('zaman aşımı');
  });
  it('explains provider statuses', () => {
    expect(explainFailure(403, '<html>')).toContain('reddetti (403)');
    expect(explainFailure(404)).toContain('404');
    expect(explainFailure(503)).toContain('503');
  });
});
