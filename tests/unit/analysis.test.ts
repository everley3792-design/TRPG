import { describe, expect, it } from 'vitest';
import { analyse } from '../../src/kernel/content/analysis';
import type { RawPack } from '../../src/kernel/content/registry';
import { loadContent } from '../helpers';

const msg = (text_key: string) => ({ text_key });
const flawed: RawPack = {
  origin: 'test:flawed',
  manifest: { mod_id: 'flawed', name: 'Flawed', version: '1.0.0', author: 'tests', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
  files: [
    { path: 'loc.json', data: { type: 'location', definitions: [{ id: 'location.flawed.vault', region: 'region.lowmere', name_key: 'item.lake_perch.name', description_key: 'item.lake_perch.desc', kind: 'room', environment: 'indoor', map: { x: 1, y: 1 }, known_by_default: false, tags: [], connections: [{ to: 'location.lowmere.square', minutes: 3 }] }] } },
    { path: 'items.json', data: { type: 'item', definitions: [{ id: 'item.flawed.key', name_key: 'item.lake_perch.name', description_key: 'item.lake_perch.desc', category: 'misc', weight: 0.1, value: 1 }] } },
    { path: 'quests.json', data: { type: 'quest', definitions: [
      { id: 'quest.flawed.a', name_key: 'item.lake_perch.name', summary_key: 'item.lake_perch.desc', stages: [{ id: 's', journal_key: 'item.lake_perch.desc', objectives: [{ id: 'o', text_key: 'item.lake_perch.desc', condition: { quest: 'quest.flawed.b', status: ['completed'] } }] }], completion_key: 'item.lake_perch.desc' },
      { id: 'quest.flawed.b', name_key: 'item.lake_perch.name', summary_key: 'item.lake_perch.desc', stages: [{ id: 's', journal_key: 'item.lake_perch.desc', objectives: [{ id: 'o', text_key: 'item.lake_perch.desc', condition: { quest: 'quest.flawed.a', status: ['completed'] } }] }], completion_key: 'item.lake_perch.desc' },
    ] } },
    { path: 'dialogues.json', data: { type: 'dialogue', definitions: [
      { id: 'dialogue.flawed.orphan', start: 'n', nodes: { n: { ...msg('item.lake_perch.desc'), end: true } } },
      { id: 'dialogue.flawed.locked', npc: 'npc.maren_tallow', offer: { label_key: 'item.lake_perch.name' }, start: 'n', nodes: { n: { ...msg('item.lake_perch.desc'), choices: [
        { id: 'open', text_key: 'item.lake_perch.name', conditions: { item: 'item.flawed.key' }, effects: [{ start_quest: 'quest.flawed.a' }], next: 'e' },
        { id: 'maybe', text_key: 'item.lake_perch.name', conditions: { not: { item: 'item.flawed.key' } }, next: 'e' }] }, e: { ...msg('item.lake_perch.desc'), end: true } } },
    ] } },
    { path: 'events.json', data: { type: 'story_event', definitions: [{ id: 'story_event.flawed.vault', trigger: 'arrive', location: 'location.flawed.vault', text_key: 'flawed.only_english' }] } },
    { path: 'en.json', data: { type: 'strings', definitions: [{ id: 'strings.flawed.en', locale: 'en', strings: { 'flawed.only_english': 'Only in English' } }] } },
  ],
};

describe('content analysis (Part 22.4–22.5)', () => {
  it('the core game has no unreachable or unwinnable content', () => {
    expect(analyse(loadContent([])).map((f) => `${f.kind}: ${f.message}`)).toEqual([]);
  });

  it('finds each kind of problem, and only in the packs asked about', () => {
    const r = loadContent([flawed]);
    const f = analyse(r, { packs: new Set(['flawed']) });
    const kinds = (k: string) => f.filter((x) => x.kind === k).map((x) => x.message);
    expect(kinds('quest_never_starts')).toEqual(['quest "quest.flawed.b" is never started by any effect']);
    expect(kinds('dialogue_never_shown')).toEqual(['dialogue "dialogue.flawed.orphan" has no offer and no event shows it']);
    expect(kinds('event_unreachable')[0]).toMatch(/hidden place nothing reveals/);
    expect(kinds('impossible_item')).toHaveLength(1); // the `not { item }` choice is not a requirement
    expect(kinds('impossible_item')[0]).toMatch(/item\.flawed\.key/);
    expect(kinds('quest_cycle')[0]).toMatch(/quest\.flawed\.(a|b) → quest\.flawed\.(a|b) → /);
    expect(kinds('missing_translation')[0]).toMatch(/1 text key\(s\) have no zh-Hant translation, e\.g\. flawed\.only_english/);
    expect(f.every((x) => x.severity === 'warning')).toBe(true);
    expect(r.hasErrors).toBe(false); // the game still runs
  });
});
