import { describe, it, expect } from 'vitest';
import { parseButtonParams } from './button-params';

describe('parseButtonParams', () => {
  it('reads an index-keyed object', () => {
    expect(parseButtonParams({ '0': 'abc', '2': ' k7Q2xD ' })).toEqual({
      0: 'abc',
      2: 'k7Q2xD',
    });
  });

  it('reads an array by position, skipping gaps', () => {
    expect(parseButtonParams([null, '', 'abc'])).toEqual({ 2: 'abc' });
  });

  it('drops non-numeric keys, out-of-range indexes and non-strings', () => {
    expect(
      parseButtonParams({ url: 'x', '-1': 'y', '10': 'z', '1': 5, '3': 'ok' })
    ).toEqual({ 3: 'ok' });
  });

  it('returns undefined when nothing usable remains', () => {
    expect(parseButtonParams(undefined)).toBeUndefined();
    expect(parseButtonParams('abc')).toBeUndefined();
    expect(parseButtonParams({ '0': '   ' })).toBeUndefined();
  });
});
