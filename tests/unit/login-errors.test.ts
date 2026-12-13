import { describe, expect, it } from 'vitest';
import { normalizeServer, serverVariants } from '../../src/providers/xtream';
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

describe('short links', () => {
  it('recognises link shorteners only', async () => {
    const { isShortLink } = await import('../../src/providers/xtream');
    expect(isShortLink('http://tinyurl.com/abc')).toBe(true);
    expect(isShortLink('https://bit.ly/x')).toBe(true);
    expect(isShortLink('http://panel.example:8080')).toBe(false);
    expect(isShortLink('http://nottinyurl.com.example/abc')).toBe(false);
  });
  it('explains a broken reply', () => {
    expect(explainFailure(502, 'PTV-SVC Network HPE_CB_headers_complete')).toContain('kısa link');
  });
});

describe('describeReply', () => {
  it('summarises a non-JSON reply without addresses or credentials', async () => {
    const { describeReply } = await import('../../src/lib/net');
    expect(describeReply('')).toBe('Yanıt: boş');
    expect(describeReply('<html><head><title>Access denied</title></head></html>')).toBe('Yanıt: "Access denied"');
    expect(describeReply('error http://x.y/get.php?username=a&password=b')).not.toMatch(/x\.y|=a|=b/);
  });
});

describe('serverVariants', () => {
  it('tries the other scheme on the same port', () => {
    expect(serverVariants('http://a.xyz:8080')).toEqual(['https://a.xyz:8080']);
  });
  it('tries port 8080 and the other scheme when no port is given', () => {
    expect(serverVariants('http://a.xyz')).toEqual(['http://a.xyz:8080', 'https://a.xyz:8080', 'https://a.xyz']);
  });
});
