import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { active, advance, L, meet, play, sys, travel, until, where } from '../play';

const stage = (s: GameSession) => s.query<{ status: string; stage: string | null }>('story.quest', { id: 'quest.main.lantern' });
const rep = (s: GameSession, f: string) => s.query<number>('factions.reputation', { faction: f });
/** A sturdier hero for the barrow: a fighter's attributes and a sword. */
const FIGHTER = { ...HERO, background: 'background.minor_nobility', attributes: { str: 15, dex: 13, con: 14, int: 8, wis: 8, cha: 8 } };

/** Puts the world where the story would be after the library research (tested in academy.test.ts). */
function toHollisStage(s: GameSession): void {
  play(s);
  sys(s, 'story.apply', { effects: [{ start_quest: 'quest.main.lantern' }, { quest_stage: { quest: 'quest.main.lantern', stage: 'hollis' } }, { give: { item: 'item.annals_page', quantity: 1 } }, { discover: L('aetherion.sealed_stacks') }] });
}

describe('main story, Act I: The Unfailing Lantern', () => {
  it('from Hollis\'s secret to the barrow\'s heart and the choice of who keeps the wick', async () => {
    const { session: s } = await newSession({ seed: 'act1', character: FIGHTER, story: true });
    toHollisStage(s);
    expect(stage(s)).toEqual({ status: 'active', stage: 'hollis' });
    // Hollis keeps the night watch.
    until(s, 23);
    meet(s, 'npc.hollis_brann');
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.hollis_brann' }).map((o) => o.dialogue)).toContain('dialogue.main.hollis');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main.hollis' }));
    play(s, ['help']);
    expect(stage(s).stage).toBe('wardens');
    expect(rep(s, 'faction.lamplighters')).toBeGreaterThanOrEqual(10);
    expect(s.query('flags.get', { flag: 'STORY_ORDER_KNOWN' })).toBe(true);
    // The warden: thin the wolves on the Charcoal Road (the ecosystem decides when it is enough).
    until(s, 9);
    meet(s, 'npc.corin_vale');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main.corin' }));
    play(s, ['wolves']);
    expect(s.query('flags.get', { flag: 'STORY_WOLF_CULL' })).toBe(true);
    const wolves = () => s.query<number>('ecosystem.share', { id: 'population.thornwood_wolves' });
    const start = wolves();
    for (let night = 0; night < 30 && wolves() > 0.6; night++) {
      until(s, 20);
      for (let walk = 0; walk < 6 && wolves() > 0.6; walk++) {
        travel(s, where(s, 'player') === L('thornwood.charcoal_road') ? 'thornwood.woodland_edge' : 'thornwood.charcoal_road');
        // Rest up between fights, at the lodge's fire (body and nerves).
        sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
        sys(s, 'wellbeing.adjust', { delta: -100, reason: 'test' });
      }
    }
    expect(wolves()).toBeLessThan(start);
    expect(wolves()).toBeLessThanOrEqual(0.6);
    until(s, 9);
    meet(s, 'npc.corin_vale');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main.corin_cull' }));
    play(s);
    expect(stage(s).stage).toBe('barrow');
    expect(rep(s, 'faction.wardens')).toBeGreaterThanOrEqual(10);
    // The barrow: the door knows the Order's words.
    travel(s, 'thornwood.barrow_mouth'); // arriving raises the door scene; the Order's words come first and open it
    expect(s.query('story.seen', { key: 'dialogue.main.door:open' })).toBe(1);
    sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
    // The wisps rise and are fought. Losing does not open the way on (K30): come back and fight again.
    for (let attempt = 0; attempt < 10 && s.query<number>('story.seen', { key: 'story_event.main_wisps_won' }) === 0; attempt++) {
      sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
      sys(s, 'wellbeing.adjust', { delta: -100, reason: 'test' }); // losses are stressful; a rested player tries again
      if (where(s, 'player') !== L('thornwood.barrow_mouth')) travel(s, 'thornwood.barrow_mouth');
      travel(s, 'barrow.antechamber');
      if (attempt === 0) expect(s.query<number>('story.seen', { key: 'dialogue.main.wisps:they_come' })).toBeGreaterThanOrEqual(1);
      if (s.query<number>('story.seen', { key: 'story_event.main_wisps_won' }) === 0) expect(s.dispatch('world.travel', { to: L('barrow.hall_of_lanterns') }).ok).toBe(false);
    }
    expect(s.query('story.seen', { key: 'story_event.main_wisps_won' })).toBe(1);
    sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
    if (where(s, 'player') !== L('barrow.antechamber')) travel(s, 'barrow.antechamber');
    travel(s, 'barrow.hall_of_lanterns');
    expect(s.query<number>('story.seen', { key: 'dialogue.main.lanterns:solved' }) + s.query<number>('story.seen', { key: 'dialogue.main.lanterns:trap' })).toBe(1);
    // The heart: try the words (a check); if it comes to a fight, fight until the wick is won.
    for (let attempt = 0; attempt < 8 && s.query<number>('inventory.count', { entity: 'player', item: 'item.ember_wick' }) === 0; attempt++) {
      sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
      if (where(s, 'player') === L('barrow.heart')) travel(s, 'barrow.hall_of_lanterns');
      travel(s, 'barrow.heart');
      play(s, ['words']);
    }
    expect(s.query('inventory.count', { entity: 'player', item: 'item.ember_wick' })).toBe(1);
    expect(stage(s).stage).toBe('return');
    // Give the wick to Hollis: the Order's lantern burns true, and the story records it.
    until(s, 23);
    meet(s, 'npc.hollis_brann');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main.give_hollis' }));
    play(s, ['give']);
    expect(stage(s).status).toBe('completed');
    expect(s.query('flags.get', { flag: 'STORY_WICK' })).toBe('order');
    expect(rep(s, 'faction.lamplighters')).toBeGreaterThanOrEqual(40);
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toEqual(expect.arrayContaining(['quest.main.lantern.done', 'dialogue.main.give_hollis.wick.give.chronicle']));
    expect(active(s)).toBeNull();
    expect(s.runtime.verify()).toEqual([]);
  });

  it('a different ending: the academy keeps the wick, and the Order remembers', async () => {
    const { session: s } = await newSession({ seed: 'act1b', character: FIGHTER, story: true });
    play(s);
    sys(s, 'story.apply', { effects: [{ start_quest: 'quest.main.lantern' }, { quest_stage: { quest: 'quest.main.lantern', stage: 'return' } }, { give: { item: 'item.ember_wick', quantity: 1 } }, { set_flag: { flag: 'STORY_WICK', value: 'carried' } }] });
    const order = rep(s, 'faction.lamplighters'), academy = rep(s, 'faction.academy');
    until(s, 10);
    meet(s, 'npc.ysolde_varrick');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main.give_ysolde' }));
    play(s, ['give']);
    expect(stage(s).status).toBe('completed');
    expect(s.query('flags.get', { flag: 'STORY_WICK' })).toBe('academy');
    expect(rep(s, 'faction.academy')).toBeGreaterThan(academy);
    expect(rep(s, 'faction.lamplighters')).toBeLessThan(order);
  });
});
