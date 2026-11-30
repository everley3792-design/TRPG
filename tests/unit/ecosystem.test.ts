import { describe, expect, it } from 'vitest';
import type { PopulationDef } from '../../src/kernel/content/schema';
import { stepDay } from '../../src/kernel/modules/ecosystem/ecosystem.module';

const pop = (id: string, capacity: number, growth: number, extra: Partial<PopulationDef> = {}): PopulationDef =>
  ({ id, name_key: 'a.b', region: 'region.r', kind: 'animal', capacity, initial: 0.5, growth, predation: 0, ...extra });

describe('ecosystem dynamics', () => {
  it('grows logistically toward capacity and never past it on its own', () => {
    const fish = pop('p.fish', 1000, 0.1);
    let v = new Map([['p.fish', 100]]);
    const seen: number[] = [];
    for (let d = 0; d < 200; d++) { v = stepDay([fish], v); seen.push(v.get('p.fish')!); }
    expect(seen[10]!).toBeGreaterThan(100);
    expect(seen[199]!).toBeGreaterThan(990);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1000);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]!); // monotone from below
  });

  it('predators hold their prey below capacity; removing predators lets prey boom', () => {
    const deer = pop('p.deer', 150, 0.05), wolves = pop('p.wolves', 24, 0.03, { prey: 'p.deer', predation: 0.1 });
    let a = new Map([['p.deer', 100], ['p.wolves', 18]]);
    let b = new Map([['p.deer', 100], ['p.wolves', 0]]);
    for (let d = 0; d < 120; d++) { a = stepDay([deer, wolves], a); b = stepDay([deer, wolves], b); }
    expect(a.get('p.deer')!).toBeLessThan(b.get('p.deer')! - 20);
    expect(b.get('p.wolves')).toBe(0); // extinct stays extinct
  });
});
