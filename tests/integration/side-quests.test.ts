import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { meet, play, sys, travel, until, where, L } from '../play';

const session = async (seed: string) => { const s = (await newSession({ seed, character: HERO, story: true })).session; play(s); return s; };
const quest = (s: GameSession, id: string) => s.query<{ id: string; status: string; stage: { id: string } }[]>('story.quests').find((q) => q.id === id);
const talk = (s: GameSession, npc: string, dialogue: string, pick: string[] = []) => { meet(s, npc); sys(s, 'story.apply', { effects: [{ meet: npc }] }); ok(s.dispatch('story.start', { dialogue })); return play(s, pick); };
const ready = (s: GameSession) => { sys(s, 'character.set_vitals', { entity: 'player', hp: 999, sp: 999 }); sys(s, 'magic.restore', { amount: 50 }); };

describe('side quests (Phase 10)', () => {
  it('Moths in the Glasshouse: keep watch at night, drive them off, and Lysande gives you her handbook', async () => {
    const s = await session('moths');
    sys(s, 'story.apply', { effects: [{ learn: 'spell:spell.arcane_bolt' }] });
    talk(s, 'npc.lysande_morrow', 'dialogue.side.moths', ['yes']);
    expect(quest(s, 'quest.side.glass_moths')?.stage.id).toBe('watch');
    for (let night = 0; night < 8 && quest(s, 'quest.side.glass_moths')!.stage.id === 'watch'; night++) {
      until(s, 19); ready(s);
      travel(s, 'aetherion.glass_gardens');
      until(s, 21); play(s);
    }
    expect(quest(s, 'quest.side.glass_moths')!.stage.id).toBe('tell');
    talk(s, 'npc.lysande_morrow', 'dialogue.side.moths_done');
    expect(quest(s, 'quest.side.glass_moths')!.status).toBe('completed');
    expect(s.query('inventory.count', { entity: 'player', item: 'item.healers_handbook' })).toBe(1);
  }, 60_000);

  it("Seren's Volatile Notes: only offered when there is something to do; three motes for her old wand", async () => {
    const s = await session('notes');
    talk(s, 'npc.seren_ashdown', 'dialogue.side.seren_motes', ['take']);
    expect(quest(s, 'quest.side.volatile_notes')!.status).toBe('active');
    meet(s, 'npc.seren_ashdown');
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.seren_ashdown' }).map((o) => o.dialogue)).not.toContain('dialogue.side.seren_motes');
    sys(s, 'inventory.give', { entity: 'player', item: 'item.aether_mote', quantity: 3 });
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.seren_ashdown' }).map((o) => o.dialogue)).toContain('dialogue.side.seren_motes');
    talk(s, 'npc.seren_ashdown', 'dialogue.side.seren_motes', ['hand']);
    expect(quest(s, 'quest.side.volatile_notes')!.status).toBe('completed');
    expect(s.query('inventory.count', { entity: 'player', item: 'item.aether_mote' })).toBe(0);
    expect(s.query('inventory.count', { entity: 'player', item: 'item.apprentice_wand' })).toBe(1);
  }, 60_000);

  it('Ash on the Charcoal Road: magic for smoke; won at night, the warden gives you a spear', async () => {
    const s = await session('ash');
    sys(s, 'story.apply', { effects: [{ learn: 'spell:spell.arcane_bolt' }, { experience: 300 }] });
    talk(s, 'npc.kestrel_aubade', 'dialogue.side.ash', ['yes']);
    for (let night = 0; night < 12 && quest(s, 'quest.side.ash_road')!.status === 'active'; night++) {
      until(s, 20); ready(s);
      if (where(s, 'player') !== L('thornwood.charcoal_road')) travel(s, 'thornwood.charcoal_road');
      until(s, 22); play(s);
    }
    expect(quest(s, 'quest.side.ash_road')!.status).toBe('completed');
    expect(s.query('inventory.count', { entity: 'player', item: 'item.spear' })).toBe(1);
    expect(s.runtime.verify()).toEqual([]);
  }, 90_000);
});
