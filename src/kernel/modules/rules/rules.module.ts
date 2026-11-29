/**
 * Rules module — sole owner of the world's configurable rules (GDD Part 15.2).
 *
 * Every declared rule's value is written when the world is created (defaults,
 * then the chosen preset, then explicit choices), so a later content or mod
 * update to a default never silently changes an existing world. Rules marked
 * `new_game_only` cannot change afterwards.
 *
 * Commands  rules.set { rule, value }
 * Queries   rules.get { rule }   rules.all → RuleState[]   rules.presets
 * Events    rules.changed { rule, from, to }
 */
import { z } from 'zod';
import { checkRuleValue } from '../../content/rules';
import type { RuleDef, RuleValue } from '../../content/schema';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { GameModule, NewGameSetup } from '../../runtime';

export interface RuleState { def: RuleDef; value: RuleValue; locked: boolean }

function stored(db: SqlDb, id: string): RuleValue | undefined {
  const row = db.get<{ value: string }>('SELECT value FROM world_rules WHERE rule_id = ?', [id]);
  return row ? (JSON.parse(row.value) as RuleValue) : undefined;
}

function write(db: SqlDb, id: string, value: RuleValue, minute: number): void {
  db.run('INSERT INTO world_rules (rule_id, value, changed_at) VALUES (?, ?, ?) ON CONFLICT(rule_id) DO UPDATE SET value = excluded.value, changed_at = excluded.changed_at', [id, JSON.stringify(value), minute]);
}

/** Resolve the initial rule values for a new world. Throws VALIDATION on any bad choice. */
export function resolveInitialRules(content: import('../../content/registry').ContentRegistry, setup: Pick<NewGameSetup, 'rulePreset' | 'rules'>): Map<string, RuleValue> {
  const values = new Map<string, RuleValue>(content.list('rule').map((r) => [r.id, r.default]));
  if (setup.rulePreset) {
    const preset = content.get('rule_preset', setup.rulePreset);
    if (!preset) throw new GameError('VALIDATION', `Unknown rule preset "${setup.rulePreset}"`);
    for (const [id, v] of Object.entries(preset.values)) values.set(id, v);
  }
  for (const [id, v] of Object.entries(setup.rules)) {
    const def = content.get('rule', id);
    if (!def) throw new GameError('VALIDATION', `Unknown rule "${id}"`);
    const problem = checkRuleValue(def, v);
    if (problem) throw new GameError('VALIDATION', problem);
    values.set(id, v as RuleValue);
  }
  return values;
}

export const rulesModule: GameModule = {
  id: 'rules',
  dependsOn: ['clock'],
  ownsTables: ['world_rules'],

  install(api) {
    const defOf = (id: string) => {
      const d = api.content.get('rule', id);
      if (!d) throw new GameError('NOT_FOUND', `Rule "${id}" is not declared`);
      return d;
    };

    api.query('rules.get', (ctx, args: { rule: string }) => stored(ctx.db, args.rule) ?? defOf(args.rule).default);
    api.query('rules.all', (ctx): RuleState[] =>
      api.content.list('rule').map((def) => ({ def, value: stored(ctx.db, def.id) ?? def.default, locked: def.new_game_only })));
    api.query('rules.presets', () => [...api.content.list('rule_preset')].sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.order - b.order));

    api.command({
      type: 'rules.set',
      owner: 'rules',
      schema: z.strictObject({ rule: z.string(), value: z.union([z.boolean(), z.number(), z.string()]) }),
      validate(_ctx, p) {
        const def = api.content.get('rule', p.rule);
        if (!def) return `Rule "${p.rule}" is not declared`;
        if (def.new_game_only) return `"${p.rule}" can only be chosen when a new world is created`;
        return checkRuleValue(def, p.value);
      },
      execute(ctx, p) {
        const from = stored(ctx.db, p.rule) ?? defOf(p.rule).default;
        if (from === p.value) return { changed: false };
        write(ctx.db, p.rule, p.value, ctx.worldMinute());
        ctx.emit({ type: 'rules.changed', payload: { rule: p.rule, from, to: p.value }, entityIds: [p.rule] });
        return { changed: true };
      },
    });
  },

  initialize(ctx, setup) {
    for (const [id, v] of resolveInitialRules(ctx.content, setup)) write(ctx.db, id, v, ctx.worldMinute());
  },

  /** Lock in values for rules that did not exist when the save was made. */
  onLoad(ctx) {
    for (const def of ctx.content.list('rule')) {
      if (stored(ctx.db, def.id) === undefined) {
        write(ctx.db, def.id, def.default, ctx.worldMinute());
        ctx.log.info('rule added to existing world with its default', { rule: def.id, value: def.default });
      }
    }
  },

  verify(ctx) {
    const problems: string[] = [];
    for (const r of ctx.db.all<{ rule_id: string; value: string }>('SELECT rule_id, value FROM world_rules')) {
      const def = ctx.content.get('rule', r.rule_id);
      if (!def) continue; // a removed mod's rule: kept, ignored
      const p = checkRuleValue(def, JSON.parse(r.value));
      if (p) problems.push(`stored rule ${p}`);
    }
    return problems;
  },
};
