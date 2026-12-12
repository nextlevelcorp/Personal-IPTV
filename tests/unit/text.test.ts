import { describe, expect, it } from 'vitest';
import { matches, normalize } from '../../src/lib/text';
import { maskHost, maskName } from '../../src/lib/url';

describe('Turkish search', () => {
  it('ignores case and Turkish letters', () => {
    expect(normalize('ÇOCUK Dünyası')).toBe('cocuk dunyasi');
    expect(normalize('İSTANBUL')).toBe('istanbul');
    expect(normalize('Işık')).toBe('isik');
    expect(matches(normalize('Şahin TV HD'), normalize('sahin hd'))).toBe(true);
    expect(matches(normalize('Kanal Bir'), normalize('iki'))).toBe(false);
  });
});

describe('masking', () => {
  it('masks hosts and names for account screens', () => {
    expect(maskHost('http://provider.example.com:8080')).toBe('pro•••.com');
    expect(maskHost('127.0.0.1:8089')).toBe('127•••');
    expect(maskName('kullanici')).toBe('ku•••');
  });
});
