/**
 * Combat module — sole owner of fights (GDD Part 10).
 *
 * Turn-based and menu-driven. Initiative orders the combatants; on the
 * player's turn the player acts (or the same AI acts for them in auto mode);
 * everyone else acts by AI until the player's turn comes round again.
 *
 * Attack: d20 + bonuses vs the target's AC (+4 while defending). Outcome bands
 * (ADR-0009): critical success doubles the damage dice, success hits, partial
 * success grazes for half, failure and critical failure miss. Player attacks
 * go through `dice.check` (transparent; conditions apply) and practise the
 * weapon's skill.
 *
 * Commands  combat.start { encounter }            (modules/system: ambushes, activities)
 *           combat.act { action, target?, item?, spell? } (player; `cast` goes through magic.channel)   combat.set_auto { auto } (player)
 * Queries   combat.active  combat.view { id? }
 * Events    combat.started / combat.ended { combat, encounter, result, experience, loot }
 *
 * While a fight is active, players may only issue combat commands (gate).
 *
 * Companions (party module) fight as allies with their own stats (content
 * `npc.combat`), acting by AI against the weakest foe; enemies choose among
 * the player and allies. The fight is lost if the player falls. Allies who
 * fall are only knocked down, and everyone who fought beside the player
 * remembers it.
 */
import { z } from 'zod';
import type { ConditionDef, EnemyDef, EncounterDef } from '../../content/schema';
import { modifier, resolveCheck, type CheckResult, type Outcome } from '../../core/d20';
import { averageDice, parseDice, rollDice } from '../../core/derived';
import { PRACTICE_MULTIPLIER } from '../../core/character-rules';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { combineEffects, type Effects } from '../../core/effects';
import type { Vitals } from '../character/vitals';

const PLAYER = 'player';
const ROUND_SECONDS = 6;
const LOG_LIMIT = 80;

export type Action = 'attack' | 'power_strike' | 'defend' | 'second_wind' | 'item' | 'cast' | 'flee' | 'auto';
type Input = { action: Exclude<Action, 'auto'>; target?: string; item?: string; spell?: string };
export const MANEUVER_COST = { power_strike: 2, second_wind: 3 } as const;

export interface Combatant {
  id: string; side: 'player' | 'ally' | 'enemy'; enemy?: string; npc?: string; name_key: string;
  hp: number; maxHp: number; sp: number; maxSp: number; ac: number; initiative: number;
  conditions: { id: string; rounds: number }[]; defending: boolean; out: 'no' | 'down' | 'fled';
  /** The spell condition this caster holds by concentration, and on whom. */
  concentration?: { condition: string; on: string } | null;
  /** Called by a spell: gone when the fight ends. */
  summoned?: boolean;
}
export interface LogEntry {
  round: number; actor: string; text_key: string; params?: Record<string, string | number>;
  /** Who it landed on (for the screen's animation). */
  target?: string;
  check?: Pick<CheckResult, 'rolls' | 'natural' | 'total' | 'dc' | 'outcome' | 'attributeModifier' | 'skillBonus' | 'modifiers'>;
  damage?: number;
}
export interface CombatState {
  encounter: string; lethal: boolean; location: string; combatants: Combatant[]; order: string[]; turn: number; round: number; log: LogEntry[]; auto: boolean;
}
export interface CombatView { id: string; status: string; state: CombatState; playerTurn: boolean; result?: CombatResult }
export interface CombatResult { result: 'won' | 'lost' | 'fled'; experience: number; loot: { item: string; quantity: number }[]; rescued?: { location: string; text_key: string; lostCopper: number }; died?: boolean; text_key: string }

const active = (ctx: QueryContext) => ctx.db.get<{ combat_id: string; state: string }>("SELECT combat_id, state FROM combats WHERE status = 'active'");
const save = (ctx: CommandContext, id: string, st: CombatState) => {
  if (st.log.length > LOG_LIMIT) st.log.splice(0, st.log.length - LOG_LIMIT);
  ctx.db.run('UPDATE combats SET state = ? WHERE combat_id = ?', [JSON.stringify(st), id]);
};
const live = (st: CombatState, side?: Combatant['side']) => st.combatants.filter((c) => c.out === 'no' && (!side || c.side === side));
const get = (st: CombatState, id: string) => st.combatants.find((c) => c.id === id)!;
const compact = (r: CheckResult): LogEntry['check'] => ({ rolls: r.rolls, natural: r.natural, total: r.total, dc: r.dc, outcome: r.outcome, attributeModifier: r.attributeModifier, skillBonus: r.skillBonus, modifiers: r.modifiers });

function combatDefs(ctx: QueryContext, c: Combatant): ConditionDef[] {
  return c.conditions.flatMap((x) => { const d = ctx.content.get('condition', x.id); return d ? [d] : []; });
}
/** Effects on a combatant: their combat conditions, plus (for the player) persistent ones. */
function effectsOf(ctx: QueryContext, c: Combatant): Effects {
  const persistent = c.side === 'player' && ctx.hasQuery('conditions.of')
    ? ctx.query<{ def: ConditionDef }[]>('conditions.of', { entity: PLAYER }).map((x) => x.def) : [];
  return combineEffects([...combatDefs(ctx, c), ...persistent]);
}
const effectiveAc = (ctx: QueryContext, c: Combatant) => c.ac + (c.defending ? 4 : 0) + effectsOf(ctx, c).ac_modifier;

function damageFor(ctx: CommandContext, outcome: Outcome, dice: string, bonus: number, extraDice: number): number {
  if (outcome !== 'critical_success' && outcome !== 'success' && outcome !== 'partial') return 0;
  // A critical rolls the damage dice twice over (the flat bonus counts once).
  const extra = extraDice + (outcome === 'critical_success' ? parseDice(dice).count + extraDice : 0);
  const total = rollDice(ctx.rng('combat'), dice, extra).total + bonus;
  return outcome === 'partial' ? Math.max(1, Math.floor(total / 2)) : Math.max(1, total);
}

function resist(ctx: QueryContext, target: Combatant, type: string, amount: number): number {
  const def = target.enemy ? ctx.content.get('enemy', target.enemy) : undefined;
  const mult = (def?.resistances as Record<string, number> | undefined)?.[type] ?? 1;
  return amount > 0 ? Math.max(1, Math.floor(amount * mult)) : 0;
}

/**
 * Log a line. English needs agreement ("you hit" vs "it hits", "hits you"),
 * so lines whose actor is the player use the `.you` variant of the key, and a
 * player target is named with the object form.
 */
function log(st: CombatState, e: LogEntry): void {
  const params = { ...(e.params ?? {}) };
  let key = e.text_key;
  if (e.actor === PLAYER && key.startsWith('combat.log.')) key = `${key}.you`;
  if (params['target'] === 'combat.you') params['target'] = 'combat.you_object';
  st.log.push({ ...e, text_key: key, params });
}

function hurt(st: CombatState, target: Combatant, amount: number): void {
  target.hp = Math.max(0, target.hp - amount);
  if (target.hp === 0) target.out = 'down';
}

function addCondition(ctx: CommandContext, target: Combatant, cond: string, st: CombatState): void {
  const def = ctx.content.get('condition', cond);
  if (!def) return;
  if (def.scope === 'persistent' && target.side === 'player') {
    ctx.dispatch('conditions.apply', { entity: PLAYER, condition: cond, source: `combat:${st.encounter}` });
  } else {
    const rounds = def.rounds ?? 3;
    const existing = target.conditions.find((c) => c.id === cond);
    if (existing) existing.rounds = Math.max(existing.rounds, rounds); else target.conditions.push({ id: cond, rounds });
  }
  log(st, { round: st.round, actor: target.id, text_key: 'combat.log.condition', params: { target: target.name_key, condition: def.name_key } });
}

// ── actions ──

function playerAttack(ctx: CommandContext, st: CombatState, me: Combatant, target: Combatant, power: boolean): void {
  const v = ctx.query<Vitals>('character.vitals', { entity: PLAYER });
  const w = v.weapon;
  const fx = effectsOf(ctx, me);
  const check = ctx.dispatch<CheckResult & { outcome: Outcome }>('dice.check', {
    entity: PLAYER, attribute: w.attribute, skill: w.skill, dc: effectiveAc(ctx, target), label_key: power ? 'combat.action.power_strike' : 'combat.action.attack',
    ...(power ? { modifiers: [{ source: 'combat.action.power_strike', value: -2 }] } : {}), ...(fx.attack_disadvantage ? { disadvantage: true } : {}),
  });
  // Attributes add to damage but never subtract from it: a weak arm hits less often, not more feebly (ADR-0010).
  const attrMod = Math.max(0, modifier(ctx.query<{ attributes: Record<string, { score: number }> }>('character.sheet', { entity: PLAYER }).attributes[w.attribute]!.score));
  const dmg = resist(ctx, target, w.damage_type, damageFor(ctx, check.outcome, w.damage, attrMod + fx.damage_modifier, power ? 1 : 0));
  hurt(st, target, dmg);
  log(st, { round: st.round, actor: me.id, text_key: dmg ? (check.outcome === 'partial' ? 'combat.log.graze' : 'combat.log.hit') : 'combat.log.miss',
    params: { actor: me.name_key, target: target.name_key, damage: dmg }, check: compact(check), damage: dmg, target: target.id });
  if (target.out === 'down') log(st, { round: st.round, actor: target.id, text_key: 'combat.log.down', params: { target: target.name_key } });
  ctx.dispatch('character.practice', { entity: PLAYER, skill: w.skill, xp: Math.round(3 * PRACTICE_MULTIPLIER[check.outcome] * 100) / 100, source: 'self' });
}

function enemyTurn(ctx: CommandContext, st: CombatState, me: Combatant): void {
  const def = ctx.content.get('enemy', me.enemy!)!;
  if (def.temperament === 'cowardly' && me.hp < me.maxHp * 0.3 && ctx.rng('combat').chance(0.6)) {
    me.out = 'fled';
    log(st, { round: st.round, actor: me.id, text_key: 'combat.log.enemy_flees', params: { actor: me.name_key } });
    return;
  }
  // The weakest of the player's side; a lucky draw may pick someone else (enemies are not tacticians).
  const friends = live(st).filter((c) => c.side !== 'enemy').sort((a, b) => a.hp - b.hp);
  const target = friends.length > 1 && ctx.rng('combat').chance(0.35) ? friends[1]! : friends[0];
  if (!target) return;
  const attack = [...def.attacks].sort((a, b) => averageDice(b.damage) - averageDice(a.damage))[0]!;
  const fx = effectsOf(ctx, me);
  const check = resolveCheck(ctx.rng('combat'), { attributeModifier: attack.to_hit, skillBonus: 0, dc: effectiveAc(ctx, target), ...(fx.check_modifier ? { modifiers: [{ source: 'conditions', value: fx.check_modifier }] } : {}), ...(fx.attack_disadvantage ? { disadvantage: true } : {}) });
  const dmg = damageFor(ctx, check.outcome, attack.damage, fx.damage_modifier, 0);
  hurt(st, target, dmg);
  if (dmg && target.side === 'player' && target.concentration) holdConcentration(ctx, st, target, dmg);
  log(st, { round: st.round, actor: me.id, text_key: dmg ? (check.outcome === 'partial' ? 'combat.log.graze' : 'combat.log.hit') : 'combat.log.miss',
    params: { actor: me.name_key, target: target.name_key, damage: dmg, attack: attack.name_key }, check: compact(check), damage: dmg, target: target.id });
  if (dmg && attack.applies && ctx.rng('combat').chance(attack.applies.chance)) addCondition(ctx, target, attack.applies.condition, st);
  if (target.out === 'down') log(st, { round: st.round, actor: target.id, text_key: 'combat.log.down', params: { target: target.name_key } });
}

/** A companion's turn: their best attack against the weakest foe. */
function allyTurn(ctx: CommandContext, st: CombatState, me: Combatant): void {
  const def = me.npc ? ctx.content.get('npc', me.npc)?.combat : me.enemy ? ctx.content.get('enemy', me.enemy) : undefined;
  const target = live(st, 'enemy').sort((a, b) => a.hp - b.hp)[0];
  if (!def || !target) return;
  const attack = [...def.attacks].sort((a, b) => averageDice(b.damage) - averageDice(a.damage))[0]!;
  const fx = effectsOf(ctx, me);
  const check = resolveCheck(ctx.rng('combat'), { attributeModifier: attack.to_hit, skillBonus: 0, dc: effectiveAc(ctx, target), ...(fx.check_modifier ? { modifiers: [{ source: 'conditions', value: fx.check_modifier }] } : {}), ...(fx.attack_disadvantage ? { disadvantage: true } : {}) });
  const dmg = resist(ctx, target, attack.damage_type, damageFor(ctx, check.outcome, attack.damage, fx.damage_modifier, 0));
  hurt(st, target, dmg);
  log(st, { round: st.round, actor: me.id, text_key: dmg ? (check.outcome === 'partial' ? 'combat.log.graze' : 'combat.log.hit') : 'combat.log.miss',
    params: { actor: me.name_key, target: target.name_key, damage: dmg, attack: attack.name_key }, check: compact(check), damage: dmg, target: target.id });
  if (target.out === 'down') log(st, { round: st.round, actor: target.id, text_key: 'combat.log.down', params: { target: target.name_key } });
}

/** The AI's choice for the player in auto mode. */
function autoChoice(ctx: QueryContext, st: CombatState, me: Combatant): Input {
  const foes = live(st, 'enemy').sort((a, b) => a.hp - b.hp);
  if (me.hp < me.maxHp * 0.35) {
    // A known healing spell first, if the wellspring allows it.
    const heal = ctx.hasQuery('magic.state') ? ctx.query<{ known: { id: string; target: string; effects: { heal: string | null }; combat: string | null }[] } | null>('magic.state')?.known.find((k) => k.effects.heal && k.combat === null && (k.target === 'self' || k.target === 'ally')) : undefined;
    if (heal) return { action: 'cast', spell: heal.id };
    const inv = ctx.query<{ items: { item: { id: string; consumable?: { usable_in_combat: boolean; heal?: string } }; quantity: number }[] }>('inventory.of', { entity: PLAYER });
    const potion = inv.items.find((i) => i.item.consumable?.usable_in_combat && i.item.consumable.heal);
    if (potion) return { action: 'item', item: potion.item.id };
    if (me.sp >= MANEUVER_COST.second_wind) return { action: 'second_wind' };
    if (me.hp < me.maxHp * 0.25) return { action: 'flee' }; // nothing left to turn it around
  }
  const target = foes[0]!;
  // A power strike trades accuracy for damage: only worth it when the blow is still likely to land.
  const w = ctx.query<Vitals>('character.vitals', { entity: PLAYER }).weapon;
  const bonus = ctx.query<{ attributeModifier: number; skillBonus: number }>('character.check_bonus', { entity: PLAYER, attribute: w.attribute, skill: w.skill });
  const hitChance = (21 - (effectiveAc(ctx, target) - (bonus.attributeModifier + bonus.skillBonus - 2))) / 20;
  // A caster whose blade is unlikely to land uses their strongest attack spell while the wellspring lasts.
  if (hitChance < 0.55 && ctx.hasQuery('magic.state')) {
    const attack = ctx.query<{ known: { id: string; target: string; effects: { damage: string | null }; combat: string | null }[] } | null>('magic.state')?.known
      .filter((k) => k.effects.damage && k.combat === null && (k.target === 'enemy' || k.target === 'all_enemies'))
      .sort((a, b) => averageDice(b.effects.damage!) * (b.target === 'all_enemies' ? foes.length : 1) - averageDice(a.effects.damage!) * (a.target === 'all_enemies' ? foes.length : 1))[0];
    if (attack) return { action: 'cast', spell: attack.id, target: target.id };
  }
  return me.sp >= MANEUVER_COST.power_strike && target.hp > 4 && hitChance >= 0.5 ? { action: 'power_strike', target: target.id } : { action: 'attack', target: target.id };
}

/** Hurt, the caster keeps a held spell with a CON check (DC 10, or half the damage if more). */
function holdConcentration(ctx: CommandContext, st: CombatState, me: Combatant, dmg: number): void {
  const held = me.concentration!;
  const holder = st.combatants.find((c) => c.id === held.on);
  if (!holder || !holder.conditions.some((c) => c.id === held.condition)) { me.concentration = null; return; }
  if (me.out !== 'no') { dropConcentration(ctx, st, me); return; }
  const r = ctx.dispatch<CheckResult & { outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: 'con', dc: Math.max(10, Math.floor(dmg / 2)), label_key: 'combat.check.concentration' });
  if (r.outcome === 'failure' || r.outcome === 'critical_failure') {
    dropConcentration(ctx, st, me);
    log(st, { round: st.round, actor: me.id, text_key: 'combat.log.concentration_lost', params: { actor: me.name_key }, check: compact(r) });
  }
}
function dropConcentration(ctx: CommandContext, st: CombatState, me: Combatant): void {
  const held = me.concentration;
  if (!held) return;
  const holder = st.combatants.find((c) => c.id === held.on);
  if (holder) holder.conditions = holder.conditions.filter((c) => c.id !== held.condition);
  me.concentration = null;
}

/** A spell in a fight: the magic module shapes it (and takes its price); its effects land here. */
function playerCast(ctx: CommandContext, st: CombatState, me: Combatant, spellId: string, targetId?: string): void {
  const s = ctx.content.get('spell', spellId)!;
  const out = ctx.dispatch<{ check: CheckResult & { outcome: Outcome }; strength: number; backlash: { damage: number; condition: string | null } | null; saveDc: number }>('magic.channel', { spell: spellId });
  log(st, { round: st.round, actor: me.id, text_key: out.strength > 0 ? 'combat.log.cast' : 'combat.log.fizzle', params: { actor: me.name_key, spell: s.name_key }, check: compact(out.check) });
  if (out.backlash) {
    if (out.backlash.damage) { hurt(st, me, out.backlash.damage); log(st, { round: st.round, actor: me.id, text_key: 'combat.log.backlash', params: { actor: me.name_key, damage: out.backlash.damage }, damage: out.backlash.damage }); }
    if (out.backlash.condition) addCondition(ctx, me, out.backlash.condition, st);
    if (me.out === 'down') log(st, { round: st.round, actor: me.id, text_key: 'combat.log.down', params: { target: me.name_key } });
  }
  if (out.strength <= 0) return;
  if (s.stamina) me.sp = Math.max(0, me.sp - s.stamina);
  const targets = s.target === 'all_enemies' ? live(st, 'enemy') : s.target === 'enemy' ? [get(st, targetId!)] : s.target === 'ally' ? [targetId ? get(st, targetId) : me] : [me];
  const resisted = (t: Combatant): boolean => {
    if (!s.resist || t.side !== 'enemy') return false;
    const lvl = ctx.content.get('enemy', t.enemy!)?.level ?? 1;
    const ok = resolveCheck(ctx.rng('combat'), { attributeModifier: Math.floor(lvl / 2), skillBonus: 0, dc: out.saveDc }).outcome.endsWith('success');
    if (ok) log(st, { round: st.round, actor: t.id, text_key: 'combat.log.resisted', params: { target: t.name_key, spell: s.name_key } });
    return ok;
  };
  for (const t of targets) {
    const saved = resisted(t);
    if (s.effects.damage) {
      const dice = parseDice(s.effects.damage.dice);
      const rolled = rollDice(ctx.rng('combat'), s.effects.damage.dice, out.strength > 1 ? dice.count : 0).total;
      const base = Math.max(1, Math.floor((out.strength < 1 ? rolled / 2 : rolled) / (saved ? 2 : 1)));
      const dmg = resist(ctx, t, s.effects.damage.type, base);
      hurt(st, t, dmg);
      log(st, { round: st.round, actor: me.id, text_key: 'combat.log.spell_hit', params: { actor: me.name_key, target: t.name_key, damage: dmg, spell: s.name_key }, damage: dmg, target: t.id });
      if (s.effects.drain && dmg) { const back = Math.max(1, Math.floor(dmg * s.effects.drain)); me.hp = Math.min(me.maxHp, me.hp + back); log(st, { round: st.round, actor: me.id, text_key: 'combat.log.spell_heal', params: { actor: me.name_key, target: me.name_key, amount: back, spell: s.name_key } }); }
      if (t.out === 'down') log(st, { round: st.round, actor: t.id, text_key: 'combat.log.down', params: { target: t.name_key } });
    }
    if (s.effects.heal && t.out === 'no') {
      const amount = Math.max(1, Math.round(rollDice(ctx.rng('combat'), s.effects.heal).total * Math.min(1.5, out.strength)));
      t.hp = Math.min(t.maxHp, t.hp + amount);
      log(st, { round: st.round, actor: me.id, text_key: 'combat.log.spell_heal', params: { actor: me.name_key, target: t.name_key, amount, spell: s.name_key }, target: t.id });
    }
    if (s.effects.cleanse.length) {
      t.conditions = t.conditions.filter((c) => !s.effects.cleanse.includes(c.id));
      if (t.side === 'player') for (const c of s.effects.cleanse) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: c });
    }
    if (s.effects.condition && out.strength >= 1 && !saved && t.out === 'no') {
      if (s.concentration) dropConcentration(ctx, st, me);
      addCondition(ctx, t, s.effects.condition, st);
      if (s.duration) { const c = t.conditions.find((x) => x.id === s.effects.condition); if (c) c.rounds = s.duration; }
      if (s.concentration) me.concentration = { condition: s.effects.condition, on: t.id };
    }
  }
  if (s.effects.summon) {
    const def = ctx.content.get('enemy', s.effects.summon)!;
    const id = `summon${st.combatants.filter((c) => c.summoned).length + 1}`;
    const hp = Math.max(1, Math.round(def.hp * Math.min(1, out.strength)));
    st.combatants.push({ id, side: 'ally', enemy: def.id, name_key: def.name_key, hp, maxHp: hp, sp: 0, maxSp: 0, ac: def.ac, initiative: def.initiative, conditions: [], defending: false, out: 'no', summoned: true });
    st.order.splice(st.turn + 1, 0, id); // it acts right after its caster
    log(st, { round: st.round, actor: me.id, text_key: 'combat.log.summoned', params: { actor: me.name_key, target: def.name_key } });
  }
}

function playerAction(ctx: CommandContext, st: CombatState, me: Combatant, a: Input): void {
  me.defending = false;
  switch (a.action) {
    case 'attack':
    case 'power_strike': {
      if (a.action === 'power_strike') me.sp -= MANEUVER_COST.power_strike;
      playerAttack(ctx, st, me, get(st, a.target!), a.action === 'power_strike');
      return;
    }
    case 'defend':
      me.defending = true;
      me.sp = Math.min(me.maxSp, me.sp + 1);
      log(st, { round: st.round, actor: me.id, text_key: 'combat.log.defend', params: { actor: me.name_key } });
      return;
    case 'second_wind': {
      me.sp -= MANEUVER_COST.second_wind;
      const con = ctx.query<{ attributes: Record<string, { score: number }> }>('character.sheet', { entity: PLAYER }).attributes['con']!.score;
      const heal = Math.max(1, rollDice(ctx.rng('combat'), '1d8').total + modifier(con));
      me.hp = Math.min(me.maxHp, me.hp + heal);
      log(st, { round: st.round, actor: me.id, text_key: 'combat.log.second_wind', params: { actor: me.name_key, amount: heal } });
      return;
    }
    case 'item': {
      const def = ctx.content.get('item', a.item!)!;
      ctx.dispatch('inventory.take', { entity: PLAYER, item: def.id, quantity: 1 });
      const c = def.consumable!;
      const heal = c.heal ? rollDice(ctx.rng('combat'), c.heal).total : 0;
      me.hp = Math.min(me.maxHp, me.hp + heal);
      me.conditions = me.conditions.filter((x) => !c.remove_conditions.includes(x.id));
      for (const cond of c.remove_conditions) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: cond });
      log(st, { round: st.round, actor: me.id, text_key: 'combat.log.item', params: { actor: me.name_key, item: def.name_key, amount: heal } });
      return;
    }
    case 'cast':
      playerCast(ctx, st, me, a.spell!, a.target);
      return;
    case 'flee': {
      const check = ctx.dispatch<CheckResult & { outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: 'dex', skill: 'skill.evasion', dc: 10 + 2 * live(st, 'enemy').length, label_key: 'combat.action.flee' });
      const ok = check.outcome === 'success' || check.outcome === 'critical_success';
      if (ok) me.out = 'fled';
      log(st, { round: st.round, actor: me.id, text_key: ok ? 'combat.log.fled' : 'combat.log.flee_failed', params: { actor: me.name_key }, check: compact(check) });
      ctx.dispatch('character.practice', { entity: PLAYER, skill: 'skill.evasion', xp: 3 * PRACTICE_MULTIPLIER[check.outcome], source: 'self' });
    }
  }
}

/** Start-of-turn effects. Returns false if the combatant loses the turn. */
function startTurn(ctx: CommandContext, st: CombatState, c: Combatant): boolean {
  if (c.side === 'enemy') c.defending = false;
  for (const def of combatDefs(ctx, c)) {
    if (def.effects.damage_per_turn) {
      const dmg = resist(ctx, c, def.effects.damage_type ?? 'poison', rollDice(ctx.rng('combat'), def.effects.damage_per_turn).total);
      hurt(st, c, dmg);
      log(st, { round: st.round, actor: c.id, text_key: 'combat.log.condition_damage', params: { target: c.name_key, condition: def.name_key, damage: dmg }, damage: dmg });
      if (c.out === 'down') { log(st, { round: st.round, actor: c.id, text_key: 'combat.log.down', params: { target: c.name_key } }); return false; }
    }
  }
  if (effectsOf(ctx, c).skip_turn) {
    log(st, { round: st.round, actor: c.id, text_key: 'combat.log.skip', params: { actor: c.name_key } });
    return false;
  }
  return true;
}

/** End-of-turn: conditions tick down, saves are attempted. */
function endTurn(ctx: CommandContext, st: CombatState, c: Combatant): void {
  c.conditions = c.conditions.filter((x) => {
    const def = ctx.content.get('condition', x.id);
    x.rounds -= 1;
    let saved = false;
    if (def?.save && x.rounds > 0) {
      if (c.side === 'player') {
        const r = ctx.dispatch<{ outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: def.save.attribute, dc: def.save.dc, label_key: def.name_key, hidden: true });
        saved = r.outcome === 'success' || r.outcome === 'critical_success';
      } else {
        const lvl = c.enemy ? ctx.content.get('enemy', c.enemy)?.level ?? 1 : ctx.content.get('npc', c.npc ?? '')?.combat?.level ?? 1;
        saved = resolveCheck(ctx.rng('combat'), { attributeModifier: Math.floor(lvl / 2), skillBonus: 0, dc: def.save.dc }).outcome.endsWith('success');
      }
    }
    if (x.rounds <= 0 || saved) { log(st, { round: st.round, actor: c.id, text_key: 'combat.log.condition_ends', params: { target: c.name_key, condition: def?.name_key ?? x.id } }); return false; }
    return true;
  });
}

function advance(st: CombatState): void {
  st.turn += 1;
  if (st.turn >= st.order.length) { st.turn = 0; st.round += 1; }
}

const over = (st: CombatState) => live(st, 'player').length === 0 || live(st, 'enemy').length === 0;

/** Run turns until it is the (manual) player's turn or the fight is over. */
function run(ctx: CommandContext, id: string, st: CombatState, playerInput?: Input): void {
  let input = playerInput;
  for (let guard = 0; guard < 500 && !over(st); guard++) {
    const c = get(st, st.order[st.turn]!);
    if (c.out !== 'no') { advance(st); continue; }
    if (c.side === 'player') {
      if (!input && !st.auto) break; // wait for the player
      if (startTurn(ctx, st, c) && c.out === 'no') playerAction(ctx, st, c, input ?? autoChoice(ctx, st, c));
      input = undefined;
    } else if (startTurn(ctx, st, c) && c.out === 'no') {
      if (c.side === 'ally') allyTurn(ctx, st, c); else enemyTurn(ctx, st, c);
    }
    if (c.out === 'no') endTurn(ctx, st, c);
    advance(st);
  }
  save(ctx, id, st);
  if (over(st)) finish(ctx, id, st);
}

function finish(ctx: CommandContext, id: string, st: CombatState): void {
  const me = get(st, PLAYER);
  const enc = ctx.content.get('encounter', st.encounter)!;
  const permadeath = !!ctx.content.get('rule', 'rule.combat.permadeath') && ctx.query<boolean>('rules.get', { rule: 'rule.combat.permadeath' });
  const result: CombatResult = me.out === 'fled' ? { result: 'fled', experience: 0, loot: [], text_key: 'combat.result.fled' }
    : me.out === 'down' ? { result: 'lost', experience: 0, loot: [], text_key: enc.lethal ? 'combat.result.lost' : 'combat.result.yielded' }
      : { result: 'won', experience: 0, loot: [], text_key: enc.victory_key };
  ctx.db.run("UPDATE combats SET status = ?, ended_at = ? WHERE combat_id = ?", [result.result, ctx.worldMinute(), id]);
  // Those who fought beside the player remember it.
  for (const a of st.combatants.filter((c) => c.side === 'ally' && c.npc)) {
    ctx.dispatch('relationships.adjust', { from: a.npc!, to: PLAYER, deltas: { trust: 3, affection: a.out === 'down' ? 1 : 3, familiarity: 3 }, reason: 'fought_together' });
    ctx.dispatch('memory.record', { owner: a.npc!, type: 'player.fought_together', subject: PLAYER, importance: 5, valence: result.result === 'won' ? 3 : 1, text_key: 'memory.npc.fought_together', params: { encounter: st.encounter }, persistence: 'lasting' });
  }

  // Fighting takes time (rounds of six seconds); everything else follows.
  ctx.dispatch('clock.advance', { minutes: Math.max(1, Math.ceil((st.round * ROUND_SECONDS) / 60)), reason: 'combat' });
  ctx.dispatch('character.set_vitals', { entity: PLAYER, hp: me.hp, sp: me.sp });

  const foes = st.combatants.filter((c) => c.side === 'enemy');
  if (result.result === 'won') {
    const xp = foes.reduce((n, f) => n + (f.out === 'down' ? ctx.content.get('enemy', f.enemy!)!.experience : 0), 0);
    result.experience = Math.round(xp * (enc.lethal ? 1 : 0.25));
    for (const f of foes.filter((x) => x.out === 'down')) {
      for (const l of ctx.content.get('enemy', f.enemy!)!.loot) {
        if (ctx.rng('loot').chance(l.chance)) {
          ctx.dispatch('inventory.give', { entity: PLAYER, item: l.item, quantity: l.quantity });
          const same = result.loot.find((x) => x.item === l.item);
          if (same) same.quantity += l.quantity; else result.loot.push({ item: l.item, quantity: l.quantity });
        }
      }
    }
  } else if (result.result === 'lost') {
    if (!enc.lethal) {
      ctx.dispatch('character.set_vitals', { entity: PLAYER, hp: Math.max(1, me.hp) });
      result.experience = Math.round(foes.reduce((n, f) => n + ctx.content.get('enemy', f.enemy!)!.experience, 0) * 0.1);
    } else if (permadeath) {
      ctx.dispatch('character.die', { entity: PLAYER, cause: st.encounter });
      result.died = true;
      result.text_key = 'combat.result.died';
    } else {
      // Rescued: hours lost, a purse lighter, battered — but alive.
      const rescue = enc.rescue ?? { location: st.location, text_key: 'combat.result.lost' };
      const copper = ctx.query<number>('inventory.money', { entity: PLAYER });
      const lost = Math.floor(copper * 0.1);
      if (lost) ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -lost, reason: 'lost while unconscious' });
      ctx.dispatch('clock.advance', { minutes: 180, reason: 'unconscious' });
      ctx.dispatch('world.place', { entity: PLAYER, location: rescue.location });
      const v = ctx.query<Vitals>('character.vitals', { entity: PLAYER });
      ctx.dispatch('character.set_vitals', { entity: PLAYER, hp: Math.max(1, Math.floor(v.maxHp / 4)) });
      if (ctx.content.get('condition', 'condition.battered')) ctx.dispatch('conditions.apply', { entity: PLAYER, condition: 'condition.battered', source: 'defeat' });
      result.rescued = { location: rescue.location, text_key: rescue.text_key, lostCopper: lost };
      result.text_key = rescue.text_key;
    }
  }
  if (result.experience) ctx.dispatch('character.gain_experience', { entity: PLAYER, amount: result.experience, source: st.encounter });
  ctx.db.run('UPDATE combats SET state = ? WHERE combat_id = ?', [JSON.stringify({ ...st, result }), id]);
  ctx.emit({ type: 'combat.ended', payload: { combat: id, encounter: st.encounter, ...result }, entityIds: [PLAYER, id] });
}

function start(ctx: CommandContext, enc: EncounterDef): string {
  const v = ctx.query<Vitals>('character.vitals', { entity: PLAYER });
  const rng = ctx.rng('combat');
  const here = ctx.query<{ locationId: string }>('world.location_of', { entity: PLAYER }).locationId;
  const combatants: (Combatant & { roll: number })[] = [{
    id: PLAYER, side: 'player', name_key: 'combat.you', hp: v.hp, maxHp: v.maxHp, sp: v.sp, maxSp: v.maxSp, ac: v.ac, initiative: v.initiative,
    conditions: [], defending: false, out: 'no', roll: rng.die(20) + v.initiative,
  }];
  // Companions fight beside the player.
  for (const id of ctx.hasQuery('party.members') ? ctx.query<string[]>('party.members') : []) {
    const npc = ctx.content.get('npc', id);
    if (!npc?.combat) continue;
    combatants.push({ id, side: 'ally', npc: id, name_key: npc.name_key, hp: npc.combat.hp, maxHp: npc.combat.hp, sp: 0, maxSp: 0, ac: npc.combat.ac, initiative: npc.combat.initiative,
      conditions: [], defending: false, out: 'no', roll: rng.die(20) + npc.combat.initiative });
  }
  let n = 0;
  for (const e of enc.enemies) {
    const def: EnemyDef = ctx.content.get('enemy', e.enemy)!;
    for (let i = 0; i < e.count; i++) {
      n++;
      combatants.push({ id: `e${n}`, side: 'enemy', enemy: def.id, name_key: def.name_key, hp: def.hp, maxHp: def.hp, sp: 0, maxSp: 0, ac: def.ac, initiative: def.initiative,
        conditions: [], defending: false, out: 'no', roll: rng.die(20) + def.initiative });
    }
  }
  // Highest roll first; ties to the player, then to the higher bonus.
  const order = [...combatants].sort((a, b) => b.roll - a.roll || (a.side === 'player' ? -1 : b.side === 'player' ? 1 : b.initiative - a.initiative)).map((c) => c.id);
  const st: CombatState = {
    encounter: enc.id, lethal: enc.lethal, location: here, order, turn: 0, round: 1, auto: false,
    combatants: combatants.map(({ roll: _r, ...c }) => c),
    log: [{ round: 1, actor: 'system', text_key: enc.intro_key }],
  };
  const id = ctx.nextId('combat');
  ctx.db.run("INSERT INTO combats (combat_id, encounter_id, status, state, started_at) VALUES (?, ?, 'active', ?, ?)", [id, enc.id, JSON.stringify(st), ctx.worldMinute()]);
  ctx.emit({ type: 'combat.started', payload: { combat: id, encounter: enc.id }, entityIds: [PLAYER, id] });
  run(ctx, id, st);
  return id;
}

export const combatModule: GameModule = {
  id: 'combat',
  dependsOn: ['character', 'dice', 'inventory', 'conditions', 'world', 'rules'],
  ownsTables: ['combats'],

  install(api) {
    api.gate((ctx, type) => (active(ctx) && !type.startsWith('combat.') ? 'combat.in_progress' : null));

    api.query('combat.active', (ctx) => active(ctx)?.combat_id ?? null);
    api.query('combat.view', (ctx, a?: { id?: string }): CombatView | null => {
      const row = a?.id
        ? ctx.db.get<{ combat_id: string; status: string; state: string }>('SELECT combat_id, status, state FROM combats WHERE combat_id = ?', [a.id])
        : ctx.db.get<{ combat_id: string; status: string; state: string }>('SELECT combat_id, status, state FROM combats ORDER BY started_at DESC, rowid DESC LIMIT 1');
      if (!row) return null;
      const st = JSON.parse(row.state) as CombatState & { result?: CombatResult };
      const cur = st.combatants.find((c) => c.id === st.order[st.turn]);
      return { id: row.combat_id, status: row.status, state: st, playerTurn: row.status === 'active' && cur?.side === 'player', ...(st.result ? { result: st.result } : {}) };
    });

    api.command({
      type: 'combat.start', owner: 'combat',
      schema: z.strictObject({ encounter: z.string() }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Fights find you; you do not summon them';
        if (active(ctx)) return 'A fight is already under way';
        if (!api.content.get('encounter', p.encounter)) return `Unknown encounter "${p.encounter}"`;
        const v = ctx.query<Vitals | null>('character.vitals', { entity: PLAYER });
        return v && !v.dead ? null : 'There is no one to fight';
      },
      execute: (ctx, p) => ({ combat: start(ctx, api.content.get('encounter', p.encounter)!) }),
    });

    api.command({
      type: 'combat.act', owner: 'combat',
      schema: z.strictObject({ action: z.enum(['attack', 'power_strike', 'defend', 'second_wind', 'item', 'cast', 'flee', 'auto']), target: z.string().optional(), item: z.string().optional(), spell: z.string().optional() }),
      validate(ctx, p) {
        const row = active(ctx);
        if (!row) return 'combat.none';
        const st = JSON.parse(row.state) as CombatState;
        const me = get(st, PLAYER);
        if (st.order[st.turn] !== PLAYER) return 'combat.not_your_turn';
        if ((p.action === 'attack' || p.action === 'power_strike') && !(p.target && live(st, 'enemy').some((c) => c.id === p.target))) return 'combat.choose_target';
        if (p.action === 'power_strike' && me.sp < MANEUVER_COST.power_strike) return 'combat.no_stamina';
        if (p.action === 'second_wind' && me.sp < MANEUVER_COST.second_wind) return 'combat.no_stamina';
        if (p.action === 'cast') {
          const spell = p.spell ? api.content.get('spell', p.spell) : undefined;
          if (!spell || !ctx.hasQuery('magic.castable')) return 'magic.unknown_spell';
          const why = ctx.query<string | null>('magic.castable', { spell: spell.id, context: 'combat' });
          if (why) return why;
          if (spell.target === 'enemy' && !(p.target && live(st, 'enemy').some((c) => c.id === p.target))) return 'combat.choose_target';
          if (spell.target === 'ally' && p.target && !live(st).some((c) => c.id === p.target && c.side !== 'enemy')) return 'combat.choose_target';
        }
        if (p.action === 'item') {
          const def = p.item ? api.content.get('item', p.item) : undefined;
          if (!def?.consumable?.usable_in_combat) return 'combat.item_unusable';
          if (ctx.query<number>('inventory.count', { entity: PLAYER, item: def.id }) < 1) return 'You do not have that';
        }
        return null;
      },
      execute(ctx, p) {
        const row = active(ctx)!;
        const st = JSON.parse(row.state) as CombatState;
        const me = get(st, PLAYER);
        const input: Input = p.action === 'auto' ? autoChoice(ctx, st, me) : { action: p.action, ...(p.target ? { target: p.target } : {}), ...(p.item ? { item: p.item } : {}), ...(p.spell ? { spell: p.spell } : {}) };
        run(ctx, row.combat_id, st, input);
        return { combat: row.combat_id };
      },
    });

    api.command({
      type: 'combat.set_auto', owner: 'combat',
      schema: z.strictObject({ auto: z.boolean() }),
      validate: (ctx) => (active(ctx) ? null : 'combat.none'),
      execute(ctx, p) {
        const row = active(ctx)!;
        const st = JSON.parse(row.state) as CombatState;
        st.auto = p.auto;
        if (p.auto) run(ctx, row.combat_id, st); else save(ctx, row.combat_id, st);
        return { auto: p.auto };
      },
    });

    // Ambushes: arriving somewhere dangerous at the wrong hour.
    api.on('world.entity_moved', (ctx, ev) => {
      const { entity, to } = ev.payload as { entity: string; to: string };
      if (entity !== PLAYER || active(ctx)) return;
      const v = ctx.query<Vitals | null>('character.vitals', { entity: PLAYER });
      if (!v || v.dead) return;
      const hour = ctx.query<{ hour: number }>('clock.now').hour;
      for (const enc of api.content.list('encounter')) {
        const a = enc.ambush;
        if (!a || a.location !== to || !a.hours.some((w) => hour >= w.from && hour < w.to)) continue;
        // Creatures from a thinned population are met less often.
        const share = enc.population && ctx.hasQuery('ecosystem.share') ? Math.min(1, ctx.query<number>('ecosystem.share', { id: enc.population })) : 1;
        if (ctx.rng('encounters').chance(a.chance * share)) { ctx.dispatch('combat.start', { encounter: enc.id }); return; }
      }
    }, { order: 40 });
  },

  verify(ctx) {
    const n = ctx.db.get<{ n: number }>("SELECT count(*) AS n FROM combats WHERE status = 'active'")!.n;
    return n > 1 ? [`${n} fights are active at once`] : [];
  },
};

