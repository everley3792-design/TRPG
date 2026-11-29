import { describe, expect, it } from 'vitest';
import { compareSemver, isValidRange, parseSemver, satisfies } from '../../src/kernel/core/semver';

describe('semver', () => {
  it('parses and compares', () => {
    expect(parseSemver('1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, pre: '' });
    expect(parseSemver('1.2')).toBeNull();
    expect(compareSemver(parseSemver('1.0.0')!, parseSemver('1.0.0-beta')!)).toBeGreaterThan(0);
  });

  it.each([
    ['0.1.0', '>=0.1.0 <1.0.0', true],
    ['1.0.0', '>=0.1.0 <1.0.0', false],
    ['0.1.5', '^0.1.0', true],
    ['0.2.0', '^0.1.0', false],
    ['1.9.0', '^1.2.0', true],
    ['2.0.0', '^1.2.0', false],
    ['1.2.9', '~1.2.0', true],
    ['1.3.0', '~1.2.0', false],
    ['3.0.0', '*', true],
    ['1.0.0', '<1.0.0 || >=2.0.0', false],
    ['2.1.0', '<1.0.0 || >=2.0.0', true],
  ])('%s satisfies %s → %s', (v, r, expected) => {
    expect(satisfies(v, r)).toBe(expected);
  });

  it('validates range syntax', () => {
    expect(isValidRange('>=0.1.0 <1.0.0')).toBe(true);
    expect(isValidRange('latest')).toBe(false);
  });
});
