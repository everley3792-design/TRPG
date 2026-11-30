import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { GameModule } from '../../src/kernel/runtime';
import { HERO, newSession, ok } from '../helpers';

/**
 * Balance regression (ADR-0010). Level-1 characters against the two core
 * encounters, auto-played over fixed seeds. The bands are design intent:
 *  - the training construct is a fair sparring partner even for a scholar
 *    with a dagger, and comfortable for a trained fighter;
 *  - a lurker at night is a real danger: roughly even for a fighter, and
 *    something a scholar should run from.
 * A content or rules change that moves these out of band fails CI.
 */
const kit: GameModule = { id: 'kit', ownsTables: [], install(api) {
  api.command({ type: 'kit.arm', owner: 'kit', schema: z.strictObject({ items: z.array(z.string()) }), execute(ctx, p) {
    for (const i of p.items) ctx.dispatch('inventory.give', { entity: 'player', item: i, quantity: 1 });
    return null;
  } });
  api.command({ type: 'kit.fight', owner: 'kit', schema: z.strictObject({ encounter: z.string() }), execute: (ctx, p) => ctx.dispatch('combat.start', p) });
} };

const DUELIST = { str: 14, dex: 15, con: 13, int: 8, wis: 8, cha: 8 };
async function winRate(attributes: Record<string, number>, gear: string[], encounter: string, n = 60): Promise<number> {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const { session } = await newSession({ character: { ...HERO, attributes }, seed: `balance-${i}`, extraModules: [kit] });
    if (gear.length) { ok(session.dispatch('kit.arm', { items: gear })); for (const g of gear) ok(session.dispatch('inventory.equip', { item: g })); }
    ok(session.dispatch('kit.fight', { encounter }));
    for (let k = 0; k < 300 && session.query('combat.active'); k++) ok(session.dispatch('combat.act', { action: 'auto' }));
    if (session.query<{ status: string }>('combat.view').status === 'won') won++;
  }
  return won / n;
}

describe('combat balance at level 1', () => {
  it('the training construct: fair for a scholar with a dagger, comfortable for a fighter', async () => {
    const scholar = await winRate(HERO.attributes, ['item.pocket_knife'], 'encounter.yard_construct');
    const fighter = await winRate(DUELIST, ['item.practice_sword'], 'encounter.yard_construct');
    console.info(`[balance] construct: scholar+dagger ${(scholar * 100).toFixed(0)}%, duelist+sword ${(fighter * 100).toFixed(0)}%`);
    expect(scholar).toBeGreaterThanOrEqual(0.1);
    expect(scholar).toBeLessThanOrEqual(0.55);
    expect(fighter).toBeGreaterThanOrEqual(0.7);
  }, 120000);

  it('a lurker at night: roughly even for a fighter, dire for a scholar', async () => {
    const fighter = await winRate(DUELIST, ['item.practice_sword'], 'encounter.drain_lurker');
    const armoured = await winRate(DUELIST, ['item.practice_sword', 'item.padded_hoodie', 'item.riot_shield'], 'encounter.drain_lurker');
    const scholar = await winRate(HERO.attributes, ['item.pocket_knife'], 'encounter.drain_lurker');
    console.info(`[balance] lurker: duelist ${(fighter * 100).toFixed(0)}%, armoured ${(armoured * 100).toFixed(0)}%, scholar ${(scholar * 100).toFixed(0)}%`);
    expect(fighter).toBeGreaterThanOrEqual(0.3);
    expect(fighter).toBeLessThanOrEqual(0.8);
    expect(armoured).toBeGreaterThan(fighter - 0.05); // armour helps
    expect(scholar).toBeLessThanOrEqual(0.25);
  }, 120000);

  it('the Mist Belt and the ruins: a lone wolf is a fair fight for a fighter; the Sunken Nave sentinel is a boss', async () => {
    const wolf = await winRate(DUELIST, ['item.practice_sword'], 'encounter.mist_wolves');
    const wolfScholar = await winRate(HERO.attributes, ['item.pocket_knife'], 'encounter.mist_wolves');
    const wisps = await winRate(DUELIST, ['item.practice_sword', 'item.padded_hoodie'], 'encounter.bell_wraiths');
    const warden = await winRate(DUELIST, ['item.practice_sword', 'item.padded_hoodie', 'item.riot_shield'], 'encounter.deep_sentinel', 40);
    console.info(`[balance] wolf: duelist ${(wolf * 100).toFixed(0)}%, scholar ${(wolfScholar * 100).toFixed(0)}%; wisps (armoured duelist) ${(wisps * 100).toFixed(0)}%; Hollow Warden at level 1 ${(warden * 100).toFixed(0)}%`);
    expect(wolf).toBeGreaterThanOrEqual(0.45);
    expect(wolf).toBeGreaterThan(wolfScholar);
    expect(wisps).toBeGreaterThanOrEqual(0.15);
    expect(warden).toBeLessThanOrEqual(0.5); // meant for a seasoned adventurer, or for the Order's words
  }, 240000);
});
