// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('parental PIN throttling', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it('blocks tries for a minute after 5 wrong PINs, then accepts the right one', async () => {
    const p = await import('../../src/lib/parental');
    p.setPin('1234');
    for (let i = 0; i < 4; i++) expect(p.checkPin('0000')).toBe(false);
    expect(p.pinWaitSeconds()).toBe(0);
    expect(p.checkPin('0000')).toBe(false);
    expect(p.pinWaitSeconds()).toBeGreaterThan(50);
    expect(p.checkPin('1234')).toBe(false); // even the right PIN waits
    expect(p.pinFailMessage()).toMatch(/saniye sonra/);
    const later = Date.now() + 61000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect(p.pinWaitSeconds()).toBe(0);
    expect(p.checkPin('1234')).toBe(true);
    vi.restoreAllMocks();
  });
});
