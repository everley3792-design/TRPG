/**
 * Content analysis for authors (Part 22.4–22.5): problems that are not
 * schema or reference errors but make content unreachable or unwinnable.
 * All findings are warnings — the game runs — and each names where to look.
 *
 *  - a quest nothing can start;
 *  - a dialogue nothing can show (no offer, no event, no hook);
 *  - an event at a hidden place nothing reveals;
 *  - an item a condition requires that nothing in the game provides;
 *  - quests whose completion depends on each other in a circle;
 *  - text missing in a language that has a table (per locale, counted).
 *
 * Used by the in-app inspector, `npm run mod:check` and the test suite.
 */
import type { ContentIssue, ContentRegistry } from './registry';
import type { ContentType } from './schema';
import { storyParts, type Condition, type Effect } from './story-schema';

export interface Finding extends ContentIssue { kind: 'quest_never_starts' | 'dialogue_never_shown' | 'event_unreachable' | 'impossible_item' | 'quest_cycle' | 'missing_translation' }

/** Conditions that must hold for the whole to hold (not under `not` or `any`). */
function required(c: Condition | undefined): Condition[] {
  if (!c) return [];
  if ('all' in c) return c.all.flatMap(required);
  if ('any' in c || 'not' in c) return [];
  return [c];
}

export function analyse(r: ContentRegistry, opts: { packs?: ReadonlySet<string> } = {}): Finding[] {
  const out: Finding[] = [];
  const mine = (type: ContentType, id: string) => { const e = r.entry(type, id); return !opts.packs || (!!e && opts.packs.has(e.pack)); };
  const where = (type: ContentType, id: string) => { const e = r.entry(type, id); return { pack: e?.pack ?? '?', path: e?.path ?? '?' }; };
  const add = (kind: Finding['kind'], type: ContentType, id: string, message: string) => out.push({ severity: 'warning', kind, ...where(type, id), message });

  // Every effect list anywhere in content.
  const effects: Effect[] = [];
  const conditions: { type: ContentType; id: string; c: Condition }[] = [];
  for (const d of [...r.list('dialogue'), ...r.list('story_event'), ...r.list('quest')]) {
    const parts = storyParts(d);
    effects.push(...parts.effects);
    const type: ContentType = 'nodes' in d ? 'dialogue' : 'trigger' in d ? 'story_event' : 'quest';
    // A quest's objectives describe its goal, not a prerequisite to reach it: only gates count.
    if (type !== 'quest') for (const c of parts.conditions) conditions.push({ type, id: d.id, c });
  }
  for (const h of r.list('hook')) { effects.push(...h.effects); if (h.conditions) conditions.push({ type: 'hook', id: h.id, c: h.conditions }); }
  for (const q of r.list('qualification')) effects.push(...q.rewards);
  for (const x of r.list('research')) effects.push(...x.rewards);

  // Quests: something must start them.
  const started = new Set(effects.flatMap((e) => ('start_quest' in e ? [e.start_quest] : [])));
  for (const q of r.list('quest')) if (mine('quest', q.id) && !started.has(q.id)) add('quest_never_starts', 'quest', q.id, `quest "${q.id}" is never started by any effect`);

  // Dialogues: an offer, an event or a hook must lead to them.
  const shown = new Set([...r.list('story_event').flatMap((e) => (e.dialogue ? [e.dialogue] : []))]);
  // A partner's evening or intimate scene is opened by the romance module (`dialogue.evening|intimacy.<name>` of a romanceable NPC).
  const partnerScene = (id: string) => { const m = /^dialogue\.(?:evening|intimacy)\.([a-z0-9]+)$/.exec(id); return !!m && r.list('npc').some((n) => n.romance?.open && n.id.replace(/^npc\./, '').split('_')[0] === m[1]); };
  for (const d of r.list('dialogue')) if (mine('dialogue', d.id) && !d.offer && !shown.has(d.id) && !partnerScene(d.id)) add('dialogue_never_shown', 'dialogue', d.id, `dialogue "${d.id}" has no offer and no event shows it`);

  // Events at hidden places that nothing reveals.
  const revealed = new Set(effects.flatMap((e) => ('discover' in e ? [e.discover] : [])));
  for (const e of r.list('story_event')) {
    if (!mine('story_event', e.id) || !e.location) continue;
    const loc = r.get('location', e.location);
    if (loc && !loc.known_by_default && !revealed.has(loc.id)) add('event_unreachable', 'story_event', e.id, `event "${e.id}" happens at "${loc.id}", a hidden place nothing reveals`);
  }

  // Items a gate requires that nothing provides.
  const sources = new Set<string>([
    ...effects.flatMap((e) => ('give' in e ? [e.give.item] : [])),
    ...r.list('shop').flatMap((s) => s.stock.map((x) => x.item)),
    ...r.list('recipe').flatMap((x) => x.outputs.map((o) => o.item)),
    ...r.list('harvest_table').flatMap((h) => h.entries.map((x) => x.item)),
    ...r.list('crop').map((c) => c.harvest.item),
    ...r.list('enemy').flatMap((e) => e.loot.map((l) => l.item)),
    ...r.list('background').flatMap((b) => b.starting_items.map((i) => i.item)),
  ]);
  for (const { type, id, c } of conditions) {
    if (!mine(type, id)) continue;
    for (const leaf of required(c)) if ('item' in leaf && !sources.has(leaf.item)) add('impossible_item', type, id, `"${id}" requires item "${leaf.item}", which nothing gives, sells, makes, grows, finds or drops`);
  }

  // Quests that wait on each other's completion.
  const needs = new Map<string, Set<string>>();
  for (const q of r.list('quest')) {
    const deps = new Set<string>();
    for (const s of q.stages) for (const o of s.objectives) for (const leaf of required(o.condition)) if ('quest' in leaf && leaf.quest !== q.id && leaf.status?.every((x) => x === 'completed')) deps.add(leaf.quest);
    needs.set(q.id, deps);
  }
  const state = new Map<string, 1 | 2>();
  const reported = new Set<string>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      const cycle = path.slice(path.indexOf(id));
      const key = [...cycle].sort().join('|');
      if (!reported.has(key) && cycle.some((q) => mine('quest', q))) { reported.add(key); add('quest_cycle', 'quest', id, `quests wait on each other's completion: ${[...cycle, id].join(' → ')}`); }
      return;
    }
    state.set(id, 1);
    for (const d of needs.get(id) ?? []) visit(d, [...path, id]);
    state.set(id, 2);
  };
  for (const id of needs.keys()) visit(id, []);

  // Text missing in other languages (only keys the content actually uses).
  const tables = new Map<string, Set<string>>();
  for (const d of r.list('strings')) {
    const set = tables.get(d.locale) ?? new Set<string>();
    for (const k of Object.keys(d.strings)) set.add(k);
    tables.set(d.locale, set);
  }
  const en = tables.get('en') ?? new Set<string>();
  const used = new Set<string>();
  const walk = (v: unknown, field = ''): void => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, field));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    else if (typeof v === 'string' && field.endsWith('_key')) used.add(v);
  };
  for (const { type, id, entry } of r.entries()) if (type !== 'strings' && (!opts.packs || opts.packs.has(entry.pack)) && mine(type, id)) walk(entry.def);
  for (const [locale, keys] of tables) {
    if (locale === 'en') continue;
    const missing = [...used].filter((k) => en.has(k) && !keys.has(k));
    if (missing.length) out.push({ severity: 'warning', kind: 'missing_translation', pack: '*', path: `strings/${locale}`, message: `${missing.length} text key(s) have no ${locale} translation, e.g. ${missing.slice(0, 3).join(', ')}` });
  }
  return [...new Map(out.map((f) => [`${f.kind}|${f.message}`, f])).values()];
}
