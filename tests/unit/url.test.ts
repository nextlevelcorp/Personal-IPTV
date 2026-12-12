import { describe, expect, it } from 'vitest';
import { redactText, redactUrl, safeHttpUrl } from '../../src/lib/url';

describe('safeHttpUrl', () => {
  it('accepts http and https', () => {
    expect(safeHttpUrl('http://example.test/a.png')).toBe('http://example.test/a.png');
    expect(safeHttpUrl(' https://example.test/x ')).toBe('https://example.test/x');
  });
  it('rejects other schemes and junk', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'vbscript:x', '', 'not a url', 'http://' + 'a'.repeat(5000)]) {
      expect(safeHttpUrl(bad)).toBeUndefined();
    }
    expect(safeHttpUrl(null)).toBeUndefined();
    expect(safeHttpUrl(undefined)).toBeUndefined();
  });
});

describe('redaction', () => {
  it('hides credentials in stream URLs', () => {
    const r = redactUrl('http://srv.test:8080/live/alice/s3cret/1234.m3u8');
    expect(r).not.toContain('alice');
    expect(r).not.toContain('s3cret');
    expect(r).toContain('1234.m3u8');
  });
  it('hides credentials in API query strings and userinfo', () => {
    const r = redactUrl('http://bob:pw@srv.test/player_api.php?username=alice&password=s3cret&action=x');
    for (const secret of ['alice', 's3cret', 'bob:pw']) expect(r).not.toContain(secret);
  });
  it('redacts URLs inside free text', () => {
    const t = redactText('failed: http://srv.test/movie/alice/s3cret/9.mkv timeout');
    expect(t).not.toContain('s3cret');
    expect(t).toContain('timeout');
  });
  it('hides credentials in catch-up URLs', () => {
    const r = redactUrl('http://srv.test/timeshift/alice/s3cret/60/2026-12-11:20-00/7.ts');
    expect(r).not.toContain('alice');
    expect(r).not.toContain('s3cret');
  });
});
