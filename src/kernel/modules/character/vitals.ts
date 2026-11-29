/**
 * Vitals and adventure progression for the character module: hit points,
 * stamina, experience, levels, attribute increases, death, and regeneration.
 */
import { z } from 'zod';
import type { ItemDef } from '../../content/schema';
import { ATTRIBUTES, modifier, PROFICIENCY_BONUS, type Attribute } from '../../core/d20';
import { armorClass, attributePointsAt, carryCapacity, levelForExperience, levelThreshold, MAX_LEVEL, maxHp, maxSp, rollDice, UNARMED } from '../../core/derived';
import type { CommandContext, ModuleApi, QueryContext } from '../../runtime';

const PLAYER = 'player';
type VitalsRow = { hp: number; sp: number; experience: number; level: number; attribute_points: number; dead: number };

export interface Weapon { item: string | null; name_key: string | null; damage: string; damage_type: string; attribute: 'str' | 'dex'; skill: string; reach: 'melee' | 'ranged' }
export interface Vitals {
  hp: number; maxHp: number; sp: number; maxSp: number;
  level: number; experience: number; nextLevel: number | null; attributePoints: number;
  ac: number; initiative: number; capacity: number; dead: boolean; weapon: Weapon;
}

const scores = (ctx: QueryContext, entity: string) =>
  Object.fromEntries(ctx.db.all<{ attribute: Attribute; score: number }>('SELECT attribute, score FROM character_attributes WHERE entity_id = ?', [entity]).map((r) => [r.attribute, r.score])) as Record<Attribute, number>;
const vitalsRow = (ctx: QueryContext, entity: string) => ctx.db.get<VitalsRow>('SELECT hp, sp, experience, level, attribute_points, dead FROM character_vitals WHERE entity_id = ?', [entity]);
const skillLevel = (ctx: QueryContext, entity: string, skill: string) => ctx.db.get<{ level: number }>('SELECT level FROM character_skills WHERE entity_id = ? AND skill_id = ?', [entity, skill])?.level ?? 0;

function gear(ctx: QueryContext, entity: string): ItemDef[] {
  if (!ctx.hasQuery('inventory.equipped')) return [];
  return Object.values(ctx.query<Record<string, string>>('inventory.equipped', { entity })).flatMap((id) => { const d = ctx.content.get('item', id); return d ? [d] : []; });
}

export function computeVitals(ctx: QueryContext, entity: string): Vitals | null {
  const v = vitalsRow(ctx, entity);
  if (!v) return null;
  const s = scores(ctx, entity);
  const items = gear(ctx, entity);
  const w = items.find((i) => i.equipment?.slot === 'main_hand' && i.equipment.weapon);
  const weapon: Weapon = w ? { item: w.id, name_key: w.name_key, ...w.equipment!.weapon! } : { item: null, name_key: null, ...UNARMED };
  const armor = items.flatMap((i) => (i.equipment?.armor ? [i.equipment.armor] : []));
  return {
    hp: v.hp, maxHp: maxHp(s.con, v.level), sp: v.sp, maxSp: maxSp(s.con, s.dex, v.level),
    level: v.level, experience: v.experience, nextLevel: v.level < MAX_LEVEL ? levelThreshold(v.level + 1) : null,
    attributePoints: v.attribute_points,
    ac: armorClass(s.dex, armor),
    initiative: modifier(s.dex) + (PROFICIENCY_BONUS[skillLevel(ctx, entity, 'skill.tactical_awareness')] ?? 0),
    capacity: carryCapacity(s.str), dead: v.dead === 1, weapon,
  };
}

export function seedVitals(ctx: CommandContext, entity: string): void {
  const s = scores(ctx, entity);
  ctx.db.run('INSERT INTO character_vitals (entity_id, hp, sp, experience, level, attribute_points) VALUES (?, ?, ?, 0, 1, 0) ON CONFLICT DO NOTHING',
    [entity, maxHp(s.con, 1), maxSp(s.con, s.dex, 1)]);
}

function setHp(ctx: CommandContext, entity: string, hp: number, reason: string): { hp: number; maxHp: number } {
  const v = computeVitals(ctx, entity)!;
  const next = Math.max(0, Math.min(v.maxHp, Math.round(hp)));
  ctx.db.run('UPDATE character_vitals SET hp = ? WHERE entity_id = ?', [next, entity]);
  if (next !== v.hp) ctx.emit({ type: 'character.hp_changed', payload: { entity, from: v.hp, to: next, reason }, entityIds: [entity] });
  return { hp: next, maxHp: v.maxHp };
}

const inCombat = (ctx: QueryContext) => ctx.hasQuery('combat.active') && !!ctx.query('combat.active');

export function installVitals(api: ModuleApi): void {
  api.query('character.vitals', (ctx, a?: { entity?: string }) => computeVitals(ctx, a?.entity ?? PLAYER));

  // Dead characters act no more.
  api.gate((ctx) => (vitalsRow(ctx, PLAYER)?.dead ? 'ui.dead' : null));

  const moduleOnly = (ctx: CommandContext) => (ctx.source === 'player' ? 'Not a player action' : null);
  const hasVitals = (ctx: QueryContext, e: string) => (vitalsRow(ctx, e) ? null : `"${e}" has no vitals`);

  api.command({
    type: 'character.damage', owner: 'character',
    schema: z.strictObject({ entity: z.string(), amount: z.number().int().min(0).optional(), dice: z.string().optional(), type: z.string(), source: z.string() }),
    validate: (ctx, p) => moduleOnly(ctx) ?? hasVitals(ctx, p.entity) ?? (p.amount === undefined && !p.dice ? 'amount or dice required' : null),
    execute(ctx, p) {
      const amount = p.amount ?? rollDice(ctx.rng('combat'), p.dice!).total;
      const v = vitalsRow(ctx, p.entity)!;
      return { ...setHp(ctx, p.entity, v.hp - Math.max(0, amount), `damage:${p.source}`), amount };
    },
  });
  api.command({
    type: 'character.heal', owner: 'character',
    schema: z.strictObject({ entity: z.string(), amount: z.number().int().min(0).optional(), dice: z.string().optional() }),
    validate: (ctx, p) => moduleOnly(ctx) ?? hasVitals(ctx, p.entity),
    execute(ctx, p) {
      const amount = p.amount ?? (p.dice ? rollDice(ctx.rng('combat'), p.dice).total : 0);
      const before = vitalsRow(ctx, p.entity)!.hp;
      const r = setHp(ctx, p.entity, before + amount, 'heal');
      return { ...r, healed: r.hp - before };
    },
  });
  api.command({
    type: 'character.set_vitals', owner: 'character',
    schema: z.strictObject({ entity: z.string(), hp: z.number().int().min(0).optional(), sp: z.number().int().min(0).optional() }),
    validate: (ctx, p) => moduleOnly(ctx) ?? hasVitals(ctx, p.entity),
    execute(ctx, p) {
      if (p.hp !== undefined) setHp(ctx, p.entity, p.hp, 'set');
      if (p.sp !== undefined) ctx.db.run('UPDATE character_vitals SET sp = ? WHERE entity_id = ?', [Math.min(p.sp, computeVitals(ctx, p.entity)!.maxSp), p.entity]);
      return computeVitals(ctx, p.entity);
    },
  });
  api.command({
    type: 'character.gain_experience', owner: 'character',
    schema: z.strictObject({ entity: z.string(), amount: z.number().int().min(0).max(100000), source: z.string() }),
    validate: (ctx, p) => moduleOnly(ctx) ?? hasVitals(ctx, p.entity),
    execute(ctx, p) {
      const v = vitalsRow(ctx, p.entity)!;
      const xp = v.experience + p.amount;
      const level = Math.max(v.level, levelForExperience(xp));
      const points = v.attribute_points + attributePointsAt(level) - attributePointsAt(v.level);
      const before = computeVitals(ctx, p.entity)!;
      ctx.db.run('UPDATE character_vitals SET experience = ?, level = ?, attribute_points = ? WHERE entity_id = ?', [xp, level, points, p.entity]);
      if (level > v.level) {
        const after = computeVitals(ctx, p.entity)!;
        // New maximum hit points arrive as hit points; stamina refills.
        ctx.db.run('UPDATE character_vitals SET hp = ?, sp = ? WHERE entity_id = ?', [Math.min(after.maxHp, v.hp + (after.maxHp - before.maxHp)), after.maxSp, p.entity]);
        ctx.emit({ type: 'character.level_up', payload: { entity: p.entity, from: v.level, to: level, attributePoints: points }, entityIds: [p.entity] });
      }
      return { experience: xp, level, leveledUp: level > v.level };
    },
  });
  api.command({
    type: 'character.raise_attribute', owner: 'character',
    schema: z.strictObject({ attribute: z.enum(ATTRIBUTES) }),
    validate(ctx, p) {
      const v = vitalsRow(ctx, PLAYER);
      if (!v || v.attribute_points < 1) return 'No attribute increase to spend';
      return scores(ctx, PLAYER)[p.attribute] >= 20 ? 'That attribute is already at its peak (20)' : null;
    },
    execute(ctx, p) {
      const before = computeVitals(ctx, PLAYER)!;
      ctx.db.run('UPDATE character_attributes SET score = score + 1 WHERE entity_id = ? AND attribute = ?', [PLAYER, p.attribute]);
      ctx.db.run('UPDATE character_vitals SET attribute_points = attribute_points - 1 WHERE entity_id = ?', [PLAYER]);
      const after = computeVitals(ctx, PLAYER)!;
      if (after.maxHp > before.maxHp) ctx.db.run('UPDATE character_vitals SET hp = hp + ? WHERE entity_id = ?', [after.maxHp - before.maxHp, PLAYER]);
      ctx.emit({ type: 'character.attribute_raised', payload: { entity: PLAYER, attribute: p.attribute }, entityIds: [PLAYER] });
      return { score: scores(ctx, PLAYER)[p.attribute] };
    },
  });
  api.command({
    type: 'character.die', owner: 'character',
    schema: z.strictObject({ entity: z.string(), cause: z.string() }),
    validate: (ctx, p) => moduleOnly(ctx) ?? hasVitals(ctx, p.entity),
    execute(ctx, p) {
      ctx.db.run('UPDATE character_vitals SET dead = 1, hp = 0 WHERE entity_id = ?', [p.entity]);
      ctx.emit({ type: 'character.died', payload: { entity: p.entity, cause: p.cause }, entityIds: [p.entity], dedupeKey: `died:${p.entity}` });
      return null;
    },
  });

  // Regeneration: at each hour boundary, outside combat. Sleep triples hit-point recovery.
  api.on('time.advanced', (ctx, ev) => {
    if (inCombat(ctx)) return;
    const { from, to } = ev.payload as { from: number; to: number };
    const hours = Math.floor(to / 60) - Math.floor(from / 60);
    if (hours <= 0) return;
    for (const r of ctx.db.all<{ entity_id: string }>('SELECT entity_id FROM character_vitals WHERE dead = 0')) {
      const v = computeVitals(ctx, r.entity_id)!;
      if (v.hp >= v.maxHp && v.sp >= v.maxSp) continue;
      const sleeping = ctx.hasQuery('activities.current') && ctx.query<{ activityId: string } | null>('activities.current', { entity: r.entity_id })?.activityId === 'activity.sleep';
      const perHour = (1 + Math.max(0, modifier(scores(ctx, r.entity_id).con))) * (sleeping ? 3 : 1);
      ctx.db.run('UPDATE character_vitals SET hp = MIN(?, hp + ?), sp = MIN(?, sp + ?) WHERE entity_id = ?', [v.maxHp, perHour * hours, v.maxSp, 3 * hours, r.entity_id]);
    }
  }, { order: 60 });
}
