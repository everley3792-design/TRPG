/**
 * Character module — sole owner of character identity, attributes and skills.
 *
 * Commands  character.create { name, species, background, age, attributes }   (player, once)
 *           character.practice { entity, skill, xp, source }                    (modules)
 * Queries   character.sheet { entity? }  character.check_bonus { entity, attribute, skill? }
 *           character.need_multipliers { entity }  character.temperature_tolerance { entity }
 * Events    character.created { entity }  character.skill_improved { entity, skill, from, to }
 *
 * The player character is female (vertical-slice requirement, GDD Part 27) and
 * must be a legal adult: the player confirms adulthood explicitly and the age
 * must lie within the species' allowed player range (≥ 18 and ≥ maturity).
 */
import { z } from 'zod';
import type { ContentRegistry } from '../../content/registry';
import type { SpeciesDef } from '../../content/schema';
import { checkPointBuy, levelForXp, NAME_RE, SELF_STUDY_CAP, XP_THRESHOLDS } from '../../core/character-rules';
import { ATTRIBUTES, modifier, PROFICIENCY_BONUS, type Attribute } from '../../core/d20';
import { GameError } from '../../core/errors';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { installVitals, seedVitals } from './vitals';

const PLAYER = 'player';

export const creationSchema = z.strictObject({
  name: z.string().trim(),
  species: z.string(),
  background: z.string(),
  age: z.number().int(),
  /** The player's explicit confirmation that the character is a legal adult. */
  adult: z.literal(true),
  attributes: z.strictObject(Object.fromEntries(ATTRIBUTES.map((a) => [a, z.number().int()])) as Record<Attribute, z.ZodNumber>),
});
export type CharacterCreation = z.infer<typeof creationSchema>;

export interface SkillState { id: string; name_key: string; category: string; attribute: Attribute; level: number; xp: number; next: number | null; capped: boolean }
export interface CharacterSheet {
  entity: string;
  name: string;
  species: SpeciesDef;
  background: { id: string; name_key: string };
  age: number;
  attributes: Record<Attribute, { score: number; modifier: number }>;
  skills: SkillState[];
}

/** Validate a creation request against content. Returns a reason, or null. */
export function checkCreation(content: ContentRegistry, c: CharacterCreation): string | null {
  if (!NAME_RE.test(c.name)) return 'Choose a name of 1–32 letters (spaces, apostrophes and hyphens allowed)';
  const species = content.get('species', c.species);
  if (!species || !species.playable) return `Unknown or unplayable species "${c.species}"`;
  if (!content.get('background', c.background)) return `Unknown background "${c.background}"`;
  if (c.age < species.min_player_age || c.age > species.max_player_age) return `Age must be between ${species.min_player_age} and ${species.max_player_age} for this species`;
  return checkPointBuy(c.attributes);
}

/** Final scores: point-buy base plus species modifiers, kept within 1–20. */
export function finalScores(species: SpeciesDef, base: Record<Attribute, number>): Record<Attribute, number> {
  return Object.fromEntries(ATTRIBUTES.map((a) => [a, Math.max(1, Math.min(20, base[a] + (species.attribute_modifiers[a] ?? 0)))])) as Record<Attribute, number>;
}

const characterOf = (ctx: QueryContext, entity: string) =>
  ctx.db.get<{ name: string; species_id: string; background_id: string; age: number }>('SELECT name, species_id, background_id, age FROM characters WHERE entity_id = ?', [entity]);

function create(ctx: CommandContext, entity: string, c: CharacterCreation): void {
  const species = ctx.content.get('species', c.species)!;
  const scores = finalScores(species, c.attributes);
  ctx.db.run('INSERT INTO characters (entity_id, name, species_id, background_id, age, legal_adult, gender, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
    [entity, c.name, c.species, c.background, c.age, 'female', ctx.worldMinute()]);
  for (const a of ATTRIBUTES) ctx.db.run('INSERT INTO character_attributes (entity_id, attribute, score) VALUES (?, ?, ?)', [entity, a, scores[a]]);
  const trained = new Set(ctx.content.get('background', c.background)!.skills);
  for (const skill of ctx.content.list('skill')) {
    const level = trained.has(skill.id) ? 1 : 0;
    ctx.db.run('INSERT INTO character_skills (entity_id, skill_id, level, xp) VALUES (?, ?, ?, ?)', [entity, skill.id, level, XP_THRESHOLDS[level]]);
  }
  seedVitals(ctx, entity);
  ctx.emit({ type: 'character.created', payload: { entity, species: c.species, background: c.background }, entityIds: [entity], dedupeKey: `character.created:${entity}` });
}

export const characterModule: GameModule = {
  id: 'character',
  dependsOn: ['clock'],
  ownsTables: ['characters', 'character_attributes', 'character_skills', 'character_vitals'],

  install(api) {
    installVitals(api);
    api.query('character.sheet', (ctx, args?: { entity?: string }): CharacterSheet | null => {
      const entity = args?.entity ?? PLAYER;
      const c = characterOf(ctx, entity);
      if (!c) return null;
      const species = api.content.get('species', c.species_id);
      if (!species) throw new GameError('CONTENT', `Species "${c.species_id}" of ${entity} is not loaded`);
      const bg = api.content.get('background', c.background_id);
      const attributes = Object.fromEntries(
        ctx.db.all<{ attribute: Attribute; score: number }>('SELECT attribute, score FROM character_attributes WHERE entity_id = ?', [entity])
          .map((r) => [r.attribute, { score: r.score, modifier: modifier(r.score) }]),
      ) as CharacterSheet['attributes'];
      const rows = new Map(ctx.db.all<{ skill_id: string; level: number; xp: number }>('SELECT skill_id, level, xp FROM character_skills WHERE entity_id = ?', [entity]).map((r) => [r.skill_id, r]));
      const skills = api.content.list('skill').map((s) => {
        const r = rows.get(s.id) ?? { level: 0, xp: 0 };
        const capped = r.level >= SELF_STUDY_CAP;
        return { id: s.id, name_key: s.name_key, category: s.category, attribute: s.attribute, level: r.level, xp: r.xp, next: r.level < 5 ? XP_THRESHOLDS[r.level + 1]! : null, capped };
      });
      return { entity, name: c.name, species, background: { id: c.background_id, name_key: bg?.name_key ?? c.background_id }, age: c.age, attributes, skills };
    });

    api.query('character.check_bonus', (ctx, args: { entity: string; attribute: Attribute; skill?: string }) => {
      const score = ctx.db.get<{ score: number }>('SELECT score FROM character_attributes WHERE entity_id = ? AND attribute = ?', [args.entity, args.attribute])?.score ?? 10;
      const level = args.skill ? ctx.db.get<{ level: number }>('SELECT level FROM character_skills WHERE entity_id = ? AND skill_id = ?', [args.entity, args.skill])?.level ?? 0 : 0;
      return { attributeModifier: modifier(score), skillBonus: PROFICIENCY_BONUS[level] ?? 0, level };
    });

    api.query('character.need_multipliers', (ctx, args: { entity: string }) => {
      const c = characterOf(ctx, args.entity);
      return (c && api.content.get('species', c.species_id)?.need_multipliers) ?? {};
    });

    api.query('character.temperature_tolerance', (ctx, args: { entity: string }) => {
      const c = characterOf(ctx, args.entity);
      return (c && api.content.get('species', c.species_id)?.temperature_tolerance) ?? { cold: 0, heat: 0 };
    });

    api.command({
      type: 'character.create',
      owner: 'character',
      schema: creationSchema,
      validate(ctx, p) {
        if (characterOf(ctx, PLAYER)) return 'Your character already exists';
        return checkCreation(ctx.content, p);
      },
      execute(ctx, p) {
        create(ctx, PLAYER, p);
        return { created: true };
      },
    });

    api.command({
      type: 'character.practice',
      owner: 'character',
      schema: z.strictObject({ entity: z.string(), skill: z.string(), xp: z.number().min(0).max(10000), source: z.enum(['self', 'instruction']) }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Skills improve through practice, not by request';
        if (!api.content.get('skill', p.skill)) return `Unknown skill "${p.skill}"`;
        return characterOf(ctx, p.entity) ? null : `"${p.entity}" has no character`;
      },
      execute(ctx, p) {
        const row = ctx.db.get<{ level: number; xp: number }>('SELECT level, xp FROM character_skills WHERE entity_id = ? AND skill_id = ?', [p.entity, p.skill]) ?? { level: 0, xp: 0 };
        const cap = p.source === 'self' ? Math.max(SELF_STUDY_CAP, row.level) : 5;
        // Experience beyond what the cap allows is not banked: self-study stops at the cap's threshold.
        const ceiling = cap >= 5 ? Infinity : XP_THRESHOLDS[cap + 1]! - 1;
        const xp = Math.min(row.xp + p.xp, Math.max(row.xp, ceiling));
        const level = Math.max(row.level, levelForXp(xp, cap));
        ctx.db.run('INSERT INTO character_skills (entity_id, skill_id, level, xp) VALUES (?, ?, ?, ?) ON CONFLICT(entity_id, skill_id) DO UPDATE SET level = excluded.level, xp = excluded.xp',
          [p.entity, p.skill, level, Math.round(xp * 100) / 100]);
        if (level > row.level) ctx.emit({ type: 'character.skill_improved', payload: { entity: p.entity, skill: p.skill, from: row.level, to: level }, entityIds: [p.entity, p.skill] });
        return { gained: Math.round((xp - row.xp) * 100) / 100, level, improved: level > row.level, capped: p.source === 'self' && level >= SELF_STUDY_CAP && xp >= ceiling };
      },
    });
  },

  initialize(ctx, setup) {
    const c = (setup as { character?: CharacterCreation }).character;
    if (!c) return;
    const parsed = creationSchema.safeParse(c);
    if (!parsed.success) throw new GameError('VALIDATION', 'Invalid character', { issues: parsed.error.issues.map((i) => i.message) });
    const problem = checkCreation(ctx.content, parsed.data);
    if (problem) throw new GameError('VALIDATION', problem);
    create(ctx, PLAYER, parsed.data);
  },

  /** Skills added by later content get a row at level 0. */
  onLoad(ctx) {
    for (const r of ctx.db.all<{ entity_id: string }>('SELECT entity_id FROM characters')) {
      seedVitals(ctx, r.entity_id); // characters from 0.6.0 gain hit points and stamina
      for (const skill of ctx.content.list('skill')) {
        ctx.db.run('INSERT INTO character_skills (entity_id, skill_id, level, xp) VALUES (?, ?, 0, 0) ON CONFLICT DO NOTHING', [r.entity_id, skill.id]);
      }
    }
  },

  verify(ctx) {
    const problems: string[] = [];
    for (const c of ctx.db.all<{ entity_id: string; species_id: string; legal_adult: number; age: number }>('SELECT entity_id, species_id, legal_adult, age FROM characters')) {
      const sp = ctx.content.get('species', c.species_id);
      if (!sp) problems.push(`${c.entity_id}: species ${c.species_id} is not loaded`);
      if (c.entity_id === PLAYER && c.legal_adult !== 1) problems.push('the player character is not marked as a legal adult');
      const n = ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM character_attributes WHERE entity_id = ?', [c.entity_id])!.n;
      if (n !== ATTRIBUTES.length) problems.push(`${c.entity_id} has ${n} attributes`);
    }
    for (const r of ctx.db.all<{ entity_id: string; skill_id: string; level: number; xp: number }>('SELECT * FROM character_skills')) {
      if (r.xp < XP_THRESHOLDS[r.level]!) problems.push(`${r.entity_id}/${r.skill_id}: level ${r.level} with only ${r.xp} xp`);
    }
    return problems;
  },
};
