/**
 * Magic module — the wellspring, learning and casting (GDD Part 6, ADR-0016).
 * Sole owner of `mana` and `spell_cooldowns`.
 *
 * Wellspring (mana): 4 + 2 × level + 2 × the best of INT/WIS/CHA modifiers
 * + any focus. It refills 1 an hour awake and 3 asleep, doubled at places
 * tagged `aether` or under an aether glimmer. Emptying it exhausts the caster
 * (condition) until it is a quarter full again.
 *
 * Learning: a spell is known through the knowledge `spell:<id>` — from
 * courses (core hooks), mentors (dialogue `learn`), research rewards, or by
 * studying a book (`teaches_spell`): a check with the discipline's skill,
 * which needs that skill at the spell's level − 1 and any spells it builds on.
 *
 * Casting: the discipline's attribute + skill + focus vs the spell's DC, −2 in
 * a hindering weather, +2 at a helping place, minus exhaustion and other
 * conditions. Critical success: full strength (combat: double dice). Success:
 * full. Partial: half (and conditions do not take). Failure: nothing, half the
 * mana spent. Critical failure: nothing, the full mana spent, and backlash.
 * A target may resist (d20 + its level vs the caster's save DC).
 * Concentration: one held spell at a time; a new one ends the old.
 * Corrupting disciplines add corruption; at 5 the caster is marked (pallor);
 * it fades by one a week.
 *
 * Commands  magic.cast { spell } (player, outside fights)   magic.study { item } (player)
 *           magic.channel { spell } (combat: spends, rolls, returns the shape)   magic.restore { amount } (modules)
 * Queries   magic.state   magic.castable { spell, context }   magic.books
 * Events    magic.cast { spell, outcome, context }   magic.learned { spell }   magic.backlash { spell }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import { modifier, type CheckResult, type Outcome } from '../../core/d20';
import { rollDice } from '../../core/derived';
import type { DisciplineDef, SpellDef } from '../../content/magic-schema';
import type { CalendarDef, ItemDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const EXHAUSTED = 'condition.mana_exhausted';
const PALLOR = 'condition.pallor';
type Row = { entity_id: string; mp: number; corruption: number; updated_at: number; concentration: string | null };
export type Context = 'combat' | 'world';

const known = (ctx: QueryContext, spell: string) => ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `spell:${spell}` });
const sheet = (ctx: QueryContext) => ctx.query<{ attributes: Record<string, { score: number }>; skills: { id: string; level: number }[] } | null>('character.sheet', { entity: PLAYER });
const level = (ctx: QueryContext) => ctx.query<{ level: number } | null>('character.vitals', { entity: PLAYER })?.level ?? 1;
const where = (ctx: QueryContext) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId ?? null;
const equipped = (ctx: QueryContext): ItemDef[] => Object.values(ctx.query<{ equipment: Record<string, ItemDef> }>('inventory.of', { entity: PLAYER }).equipment ?? {});
const focus = (ctx: QueryContext) => equipped(ctx).reduce((a, i) => ({ casting: a.casting + (i.equipment?.focus?.casting ?? 0), mana: a.mana + (i.equipment?.focus?.mana ?? 0) }), { casting: 0, mana: 0 });

export function maxMana(ctx: QueryContext): number {
  const s = sheet(ctx);
  if (!s) return 0;
  const best = Math.max(...['int', 'wis', 'cha'].map((a) => modifier(s.attributes[a]?.score ?? 10)));
  return 4 + 2 * level(ctx) + 2 * Math.max(0, best) + focus(ctx).mana;
}
const row = (ctx: QueryContext) => ctx.db.get<Row>('SELECT * FROM mana WHERE entity_id = ?', [PLAYER]);
/** Current mana (a caster who has never drawn on it is full). */
const mana = (ctx: QueryContext) => Math.min(maxMana(ctx), row(ctx)?.mp ?? maxMana(ctx));
function write(ctx: CommandContext, patch: Partial<Row>): void {
  const cur = row(ctx) ?? { entity_id: PLAYER, mp: maxMana(ctx), corruption: 0, updated_at: ctx.worldMinute(), concentration: null };
  const r = { ...cur, ...patch };
  ctx.db.run(`INSERT INTO mana (entity_id, mp, corruption, updated_at, concentration) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(entity_id) DO UPDATE SET mp = excluded.mp, corruption = excluded.corruption, updated_at = excluded.updated_at, concentration = excluded.concentration`,
  [PLAYER, Math.round(r.mp * 100) / 100, r.corruption, r.updated_at, r.concentration]);
}

const discipline = (ctx: QueryContext, s: SpellDef) => ctx.content.get('discipline', s.discipline) as DisciplineDef;
const skillLevel = (ctx: QueryContext, skill: string) => sheet(ctx)?.skills.find((x) => x.id === skill)?.level ?? 0;

/** Place and weather modifiers to shaping, with their sources (shown on the dice card). */
function environment(ctx: QueryContext, s: SpellDef): { source: string; value: number }[] {
  const out: { source: string; value: number }[] = [];
  const w = ctx.query<{ weather: { id: string }; environment: string } | null>('weather.here', { entity: PLAYER });
  if (w && w.environment !== 'indoor' && s.environment.hindered_by.includes(w.weather.id)) out.push({ source: 'magic.env.weather', value: -2 });
  const loc = ctx.content.get('location', where(ctx) ?? '');
  if (loc && s.environment.helped_by_tags.some((t) => loc.tags.includes(t))) out.push({ source: 'magic.env.place', value: 2 });
  const f = focus(ctx).casting;
  if (f) out.push({ source: 'magic.env.focus', value: f });
  return out;
}

/** The DC a target must meet to resist this caster's spell. */
export function saveDc(ctx: QueryContext, s: SpellDef): number {
  const d = discipline(ctx, s);
  const b = ctx.query<{ attributeModifier: number; skillBonus: number }>('character.check_bonus', { entity: PLAYER, attribute: d.attribute, skill: d.skill });
  return 8 + b.attributeModifier + b.skillBonus + focus(ctx).casting;
}

/** Why the player cannot cast `s` here and now (null: they can). */
export function castable(ctx: QueryContext, s: SpellDef | undefined, context: Context): string | null {
  if (!s) return 'magic.unknown_spell';
  if (!known(ctx, s.id)) return 'magic.not_known';
  if (context === 'world' && s.use === 'combat') return 'magic.only_in_combat';
  if (context === 'combat' && s.use === 'world') return 'magic.not_in_combat';
  if (context === 'world' && ctx.query('combat.active')) return 'magic.in_combat';
  if (mana(ctx) < s.mana) return 'magic.no_mana';
  if (s.stamina && (ctx.query<{ sp: number }>('character.vitals', { entity: PLAYER })?.sp ?? 0) < s.stamina) return 'combat.no_stamina';
  for (const c of s.components) if (ctx.query<number>('inventory.count', { entity: PLAYER, item: c.item }) < c.quantity) return 'magic.no_components';
  const cd = ctx.db.get<{ ready_at: number }>('SELECT ready_at FROM spell_cooldowns WHERE entity_id = ? AND spell_id = ?', [PLAYER, s.id]);
  if (cd && cd.ready_at > ctx.worldMinute()) return 'magic.cooling_down';
  return null;
}

/** Spend, roll, and settle the price of a cast. Returns how well it was shaped. */
function shape(ctx: CommandContext, s: SpellDef, context: Context): { check: CheckResult & { outcome: Outcome }; strength: number; backlash: { damage: number; condition: string | null } | null; saveDc: number } {
  const d = discipline(ctx, s);
  const check = ctx.dispatch<CheckResult & { outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: d.attribute, skill: d.skill, dc: s.dc, label_key: s.name_key, modifiers: environment(ctx, s) });
  const failed = check.outcome === 'failure' || check.outcome === 'critical_failure';
  const spent = check.outcome === 'failure' ? Math.ceil(s.mana / 2) : s.mana + (check.outcome === 'critical_failure' ? s.backlash.mana_burn : 0);
  const r = row(ctx);
  const left = Math.max(0, mana(ctx) - spent);
  const corrupt = d.corrupting && !failed ? 1 : 0;
  write(ctx, { mp: left, corruption: (r?.corruption ?? 0) + corrupt, updated_at: ctx.worldMinute() });
  if (s.stamina && !failed && context === 'world') ctx.dispatch('character.set_vitals', { entity: PLAYER, sp: Math.max(0, (ctx.query<{ sp: number }>('character.vitals', { entity: PLAYER })?.sp ?? 0) - s.stamina) });
  if (!failed) for (const c of s.components.filter((x) => x.consumed)) ctx.dispatch('inventory.take', { entity: PLAYER, item: c.item, quantity: c.quantity });
  if (s.cooldown_minutes && !failed) ctx.db.run('INSERT INTO spell_cooldowns (entity_id, spell_id, ready_at) VALUES (?, ?, ?) ON CONFLICT(entity_id, spell_id) DO UPDATE SET ready_at = excluded.ready_at', [PLAYER, s.id, ctx.worldMinute() + s.cooldown_minutes]);
  if (left <= 0 && ctx.content.get('condition', EXHAUSTED)) ctx.dispatch('conditions.apply', { entity: PLAYER, condition: EXHAUSTED, source: 'magic' });
  if (corrupt && (r?.corruption ?? 0) + corrupt >= 5 && ctx.content.get('condition', PALLOR)) ctx.dispatch('conditions.apply', { entity: PLAYER, condition: PALLOR, source: 'magic' });
  ctx.dispatch('character.practice', { entity: PLAYER, skill: d.skill, xp: { critical_success: 8, success: 6, partial: 4, failure: 2, critical_failure: 3 }[check.outcome], source: 'self' });
  let backlash: { damage: number; condition: string | null } | null = null;
  if (check.outcome === 'critical_failure') {
    const dmg = s.backlash.damage ? rollDice(ctx.rng('magic'), s.backlash.damage).total : 0;
    backlash = { damage: dmg, condition: s.backlash.condition ?? null };
    ctx.emit({ type: 'magic.backlash', payload: { spell: s.id, damage: dmg, context }, entityIds: [PLAYER, s.id] });
  }
  ctx.emit({ type: 'magic.cast', payload: { spell: s.id, outcome: check.outcome, context }, entityIds: [PLAYER, s.id] });
  const strength = { critical_success: 1.5, success: 1, partial: 0.5, failure: 0, critical_failure: 0 }[check.outcome];
  return { check, strength, backlash, saveDc: saveDc(ctx, s) };
}

export interface SpellView {
  id: string; name_key: string; description_key: string; discipline: { id: string; name_key: string; sigil: string }; level: number;
  mana: number; stamina: number; use: SpellDef['use']; minutes: number; range: SpellDef['range']; target: SpellDef['target']; duration: number | null;
  concentration: boolean; components: { item: string; quantity: number; consumed: boolean }[]; dc: number; resist: string | null;
  effects: { damage: string | null; damageType: string | null; heal: string | null; condition: string | null; summon: string | null; drain: number };
  backlash: SpellDef['backlash']; upgrade: string | null; cooldownUntil: number | null;
  world: string | null; combat: string | null;
}
function view(ctx: QueryContext, s: SpellDef): SpellView {
  const d = discipline(ctx, s);
  const cd = ctx.db.get<{ ready_at: number }>('SELECT ready_at FROM spell_cooldowns WHERE entity_id = ? AND spell_id = ?', [PLAYER, s.id]);
  return {
    id: s.id, name_key: s.name_key, description_key: s.description_key, discipline: { id: d.id, name_key: d.name_key, sigil: d.sigil }, level: s.level,
    mana: s.mana, stamina: s.stamina, use: s.use, minutes: s.minutes, range: s.range, target: s.target, duration: s.duration ?? null, concentration: s.concentration,
    components: s.components.map((c) => ({ item: c.item, quantity: c.quantity, consumed: c.consumed })), dc: s.dc, resist: s.resist ?? null,
    effects: { damage: s.effects.damage?.dice ?? null, damageType: s.effects.damage?.type ?? null, heal: s.effects.heal ?? null, condition: s.effects.condition ?? null, summon: s.effects.summon ?? null, drain: s.effects.drain },
    backlash: s.backlash, upgrade: s.upgrade ?? null, cooldownUntil: cd && cd.ready_at > ctx.worldMinute() ? cd.ready_at : null,
    world: s.use === 'combat' ? 'magic.only_in_combat' : castable(ctx, s, 'world'),
    combat: s.use === 'world' ? 'magic.not_in_combat' : castable(ctx, s, 'combat'),
  };
}

/** Why the player cannot study this book now (null: they can). */
function studyable(ctx: QueryContext, item: ItemDef | undefined): string | null {
  const s = item?.teaches_spell ? ctx.content.get('spell', item.teaches_spell) : undefined;
  if (!item || !s) return 'magic.not_a_book';
  if (ctx.query<number>('inventory.count', { entity: PLAYER, item: item.id }) < 1) return 'magic.no_book';
  if (known(ctx, s.id)) return 'magic.already_known';
  if (skillLevel(ctx, discipline(ctx, s).skill) < s.level - 1) return 'magic.too_advanced';
  if (s.requires.some((x) => !known(ctx, x))) return 'magic.needs_basics';
  if (ctx.query('combat.active')) return 'magic.in_combat';
  return null;
}

export const magicModule: GameModule = {
  id: 'magic',
  dependsOn: ['character', 'knowledge', 'dice', 'inventory', 'conditions', 'activities', 'story', 'weather', 'combat'],
  ownsTables: ['mana', 'spell_cooldowns'],

  install(api) {
    const spell = (id: string) => api.content.get('spell', id);
    api.query('magic.state', (ctx) => {
      if (!sheet(ctx)) return null;
      const r = row(ctx);
      const spells = api.content.list('spell').filter((s) => known(ctx, s.id)).sort((a, b) => a.discipline.localeCompare(b.discipline) || a.level - b.level || a.id.localeCompare(b.id));
      return { mp: Math.floor(mana(ctx)), maxMp: maxMana(ctx), corruption: r?.corruption ?? 0, concentration: r?.concentration ?? null, known: spells.map((s) => view(ctx, s)) };
    });
    api.query('magic.castable', (ctx, a: { spell: string; context: Context }) => castable(ctx, spell(a.spell), a.context));
    api.query('magic.spell', (ctx, a: { spell: string }) => { const s = spell(a.spell); return s ? view(ctx, s) : null; });
    api.query('magic.save_dc', (ctx, a: { spell: string }) => { const s = spell(a.spell); return s ? saveDc(ctx, s) : null; });
    api.query('magic.books', (ctx) => ctx.query<{ items: { item: ItemDef }[] }>('inventory.of', { entity: PLAYER }).items
      .filter((x) => x.item.teaches_spell).map((x) => ({ item: x.item.id, spell: x.item.teaches_spell!, reason: studyable(ctx, x.item) })));

    const spellArg = z.strictObject({ spell: z.string() });

    /** Outside fights: shape the spell, pay its price, and let it work on the world. */
    api.command({
      type: 'magic.cast', owner: 'magic', schema: spellArg,
      validate: (ctx, p) => castable(ctx, spell(p.spell), 'world'),
      execute(ctx, p) {
        const s = spell(p.spell)!;
        if (s.minutes > 1) ctx.dispatch('clock.advance', { minutes: s.minutes, reason: `magic:${s.id}` });
        const out = shape(ctx, s, 'world');
        if (out.backlash) {
          if (out.backlash.damage) ctx.dispatch('character.damage', { entity: PLAYER, amount: out.backlash.damage, type: 'arcane', source: `backlash:${s.id}` });
          if (out.backlash.condition) applyPersistent(ctx, out.backlash.condition, null);
        }
        if (out.strength > 0) {
          if (s.effects.heal) ctx.dispatch('character.heal', { entity: PLAYER, amount: Math.max(1, Math.round(rollDice(ctx.rng('magic'), s.effects.heal).total * out.strength)) });
          for (const c of s.effects.cleanse) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: c });
          if (s.effects.condition && out.strength >= 1) {
            if (s.concentration) {
              const held = row(ctx)?.concentration;
              if (held) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: held });
              write(ctx, { concentration: s.effects.condition });
            }
            applyPersistent(ctx, s.effects.condition, s.duration ?? null);
          }
          if (s.effects.world.length && out.strength >= 1) ctx.dispatch('story.apply', { effects: s.effects.world });
        }
        return { check: out.check, strength: out.strength, backlash: out.backlash };
      },
    });

    /** In a fight: the combat module asks for a cast, applies its effects in the fight, and keeps HP there. */
    api.command({
      type: 'magic.channel', owner: 'magic', unlogged: true, schema: spellArg,
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : castable(ctx, spell(p.spell), 'combat')),
      execute: (ctx, p) => shape(ctx, spell(p.spell)!, 'combat'),
    });

    api.command({
      type: 'magic.study', owner: 'magic', schema: z.strictObject({ item: z.string() }),
      validate: (ctx, p) => studyable(ctx, api.content.get('item', p.item)),
      execute(ctx, p) {
        const item = api.content.get('item', p.item)!;
        const s = spell(item.teaches_spell!)!;
        const d = discipline(ctx, s);
        const spent = ctx.dispatch<{ minutes: number }>('activities.spend', { activity: api.content.get('activity', 'activity.study.research') ? 'activity.study.research' : 'activity.wait', minutes: 60 + 30 * s.level });
        const check = ctx.dispatch<CheckResult & { outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: d.attribute, skill: d.skill, dc: s.dc, label_key: 'magic.check.study' });
        const learned = check.outcome === 'success' || check.outcome === 'critical_success';
        ctx.dispatch('character.practice', { entity: PLAYER, skill: d.skill, xp: learned ? 10 : 5, source: 'self' });
        if (learned) {
          ctx.dispatch('knowledge.learn', { entity: PLAYER, key: `spell:${s.id}` });
          ctx.emit({ type: 'magic.learned', payload: { spell: s.id, from: item.id }, entityIds: [PLAYER, s.id] });
        }
        return { check, learned, spell: s.id, minutes: spent.minutes };
      },
    });

    api.command({
      type: 'magic.restore', owner: 'magic', unlogged: true, schema: z.strictObject({ amount: z.number().min(0).max(100) }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) { write(ctx, { mp: Math.min(maxMana(ctx), mana(ctx) + p.amount), updated_at: ctx.worldMinute() }); return { mp: mana(ctx) }; },
    });

    // A spell learned any way (course hook, mentor, research) is announced the same way.
    api.on('knowledge.learned', (ctx, ev) => {
      const pl = ev.payload as { entity: string; key: string };
      if (pl.entity === PLAYER && pl.key.startsWith('spell:') && spell(pl.key.slice(6))) ctx.emit({ type: 'magic.learned', payload: { spell: pl.key.slice(6), from: null }, entityIds: [PLAYER] });
    }, { order: 60 });

    // The wellspring refills with time; faster asleep, and where aether is thick.
    api.on('time.advanced', (ctx, ev) => {
      if (!sheet(ctx)) return;
      const { from, to } = ev.payload as { from: number; to: number };
      const r = row(ctx);
      if (!r) return; // full until first drawn on
      const max = maxMana(ctx);
      const asleep = ctx.query<{ activityId: string } | null>('activities.current', { entity: PLAYER })?.activityId === 'activity.sleep';
      const loc = ctx.content.get('location', where(ctx) ?? '');
      const glimmer = ctx.query<{ weather: { id: string } } | null>('weather.here', { entity: PLAYER })?.weather.id === 'weather.aether_glimmer';
      const rate = (asleep ? 3 : 1) * (loc?.tags.includes('aether') || glimmer ? 2 : 1);
      const mp = Math.min(max, r.mp + (rate * (to - from)) / 60);
      if (mp !== r.mp) write(ctx, { mp, updated_at: to });
      if (mp >= max / 4 && ctx.query<{ def: { id: string } }[]>('conditions.of', { entity: PLAYER }).some((c) => c.def.id === EXHAUSTED)) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: EXHAUSTED });
      // A held spell lasts only as long as its condition does.
      if (r.concentration && !ctx.query<{ def: { id: string } }[]>('conditions.of', { entity: PLAYER }).some((c) => c.def.id === r.concentration)) write(ctx, { concentration: null });
    }, { order: 36 });

    // Corruption fades by one a week; the mark lifts below five.
    api.on('time.day_started', (ctx) => {
      const r = row(ctx);
      if (!r?.corruption) return;
      const day = Math.floor(ctx.worldMinute() / metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay);
      if (day % 7 !== 0) return;
      write(ctx, { corruption: r.corruption - 1 });
      if (r.corruption - 1 < 5 && ctx.content.get('condition', PALLOR)) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: PALLOR });
    }, { order: 70 });

    function applyPersistent(ctx: CommandContext, condition: string, minutes: number | null): void {
      const def = api.content.get('condition', condition);
      if (def?.scope !== 'persistent') return;
      ctx.dispatch('conditions.apply', { entity: PLAYER, condition, source: 'magic', ...(minutes ? { minutes } : {}) });
    }
  },

  verify(ctx) {
    const problems: string[] = [];
    const r = ctx.db.get<Row>('SELECT * FROM mana WHERE entity_id = ?', [PLAYER]);
    if (r && (r.mp < 0 || !Number.isFinite(r.mp))) problems.push(`mana is ${r.mp}`);
    if (r && r.corruption < 0) problems.push(`corruption is ${r.corruption}`);
    return problems;
  },
};
