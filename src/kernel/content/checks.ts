/**
 * Whole-registry consistency checks that a single schema cannot express.
 * They run after references resolve; each returns issues attributed to the
 * pack and file that defined the offending definition.
 */
import type { ContentIssue, ContentRegistry } from './registry';
import { checkPointBuy } from '../core/character-rules';
import { checkRuleValue } from './rules';
import { storyParts } from './story-schema';

type Check = (r: ContentRegistry) => ContentIssue[];

const at = (r: ContentRegistry, type: 'location' | 'rule' | 'rule_preset' | 'need' | 'climate' | 'temperature_band' | 'schedule' | 'npc' | 'attribute_preset' | 'species' | 'background', id: string, severity: ContentIssue['severity'], message: string): ContentIssue => {
  const e = r.entry(type, id);
  return { severity, pack: e?.pack ?? '?', path: e?.path ?? '?', message };
};

/** No location may be its own ancestor. */
const parentCycles: Check = (r) => {
  const out: ContentIssue[] = [];
  for (const loc of r.list('location')) {
    const seen = new Set<string>([loc.id]);
    let cur = loc.parent;
    while (cur) {
      if (seen.has(cur)) { out.push(at(r, 'location', loc.id, 'error', `location "${loc.id}" has a parent cycle through "${cur}"`)); break; }
      seen.add(cur);
      cur = r.get('location', cur)?.parent;
    }
  }
  return out;
};

/** Each travel edge is declared once, never to itself, and a child sits in its parent's region. */
const travelEdges: Check = (r) => {
  const out: ContentIssue[] = [];
  const declared = new Map<string, string>(); // "a→b" → declaring location
  for (const loc of r.list('location')) {
    for (const c of loc.connections) {
      if (c.to === loc.id) { out.push(at(r, 'location', loc.id, 'error', `location "${loc.id}" connects to itself`)); continue; }
      const dirs = c.bidirectional ? [`${loc.id}→${c.to}`, `${c.to}→${loc.id}`] : [`${loc.id}→${c.to}`];
      for (const d of dirs) {
        const prev = declared.get(d);
        if (prev) out.push(at(r, 'location', loc.id, 'error', `travel edge ${d} is declared by both "${prev}" and "${loc.id}"; declare it once`));
        else declared.set(d, loc.id);
      }
    }
    const parent = loc.parent ? r.get('location', loc.parent) : undefined;
    if (parent && parent.region !== loc.region) {
      out.push(at(r, 'location', loc.id, 'error', `location "${loc.id}" is in region "${loc.region}" but its parent "${parent.id}" is in "${parent.region}"`));
    }
  }
  return out;
};

/** A known-by-default location nobody can reach is almost always a content mistake. */
const reachability: Check = (r) => {
  const presets = r.list('world_preset');
  if (!presets.length) return [];
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => adj.set(a, [...(adj.get(a) ?? []), b]);
  for (const loc of r.list('location')) for (const c of loc.connections) { add(loc.id, c.to); if (c.bidirectional) add(c.to, loc.id); }
  const reached = new Set<string>();
  for (const p of presets) {
    const stack = [p.start_location];
    while (stack.length) {
      const cur = stack.pop()!;
      if (reached.has(cur)) continue;
      reached.add(cur);
      for (const n of adj.get(cur) ?? []) stack.push(n);
    }
  }
  return r.list('location')
    .filter((l) => l.known_by_default && !reached.has(l.id))
    .map((l) => at(r, 'location', l.id, 'warning', `location "${l.id}" cannot be reached from any world preset's start location`));
};

/** Rule defaults and preset values must be valid for their rule; need toggles must be boolean rules. */
const ruleValues: Check = (r) => {
  const out: ContentIssue[] = [];
  for (const rule of r.list('rule')) {
    const p = checkRuleValue(rule, rule.default);
    if (p) out.push(at(r, 'rule', rule.id, 'error', `default: ${p}`));
  }
  for (const preset of r.list('rule_preset')) {
    for (const [id, v] of Object.entries(preset.values)) {
      const rule = r.get('rule', id);
      const p = rule && checkRuleValue(rule, v);
      if (p) out.push(at(r, 'rule_preset', preset.id, 'error', `values.${id}: ${p}`));
    }
  }
  if (r.list('rule_preset').filter((p) => p.recommended).length > 1) {
    out.push(at(r, 'rule_preset', r.list('rule_preset').find((p) => p.recommended)!.id, 'warning', 'more than one rule preset is marked recommended'));
  }
  for (const need of r.list('need')) {
    const rule = need.enabled_by_rule ? r.get('rule', need.enabled_by_rule) : undefined;
    if (rule && rule.type !== 'boolean') out.push(at(r, 'need', need.id, 'error', `enabled_by_rule "${rule.id}" must be a boolean rule`));
  }
  return out;
};

/**
 * Climates must name real calendar seasons, cover every season of every
 * calendar, and leave each season at least one weather possible at every
 * temperature it can reach. Temperature bands must not overlap.
 */
const climates: Check = (r) => {
  const out: ContentIssue[] = [];
  const seasons = new Set(r.list('calendar').flatMap((c) => c.seasons.map((s) => s.id)));
  for (const c of r.list('climate')) {
    for (const id of Object.keys(c.seasons)) if (!seasons.has(id)) out.push(at(r, 'climate', c.id, 'error', `season "${id}" is not a season of any loaded calendar`));
    for (const id of seasons) if (!c.seasons[id]) out.push(at(r, 'climate', c.id, 'error', `no entry for season "${id}"`));
    for (const [sid, s] of Object.entries(c.seasons)) {
      const lo = s.temp_mean - s.temp_range - s.diurnal, hi = s.temp_mean + s.temp_range + s.diurnal;
      for (let t = Math.floor(lo); t <= Math.ceil(hi); t++) {
        const any = Object.entries(s.weather).some(([wid, w]) => {
          const def = r.get('weather', wid);
          return w > 0 && def && (def.min_temp === undefined || t >= def.min_temp) && (def.max_temp === undefined || t <= def.max_temp);
        });
        if (!any) { out.push(at(r, 'climate', c.id, 'error', `season "${sid}" has no possible weather at ${t} °C`)); break; }
      }
    }
  }
  const bands = [...r.list('temperature_band')].sort((a, b) => (a.from ?? -Infinity) - (b.from ?? -Infinity));
  for (let i = 1; i < bands.length; i++) {
    const prev = bands[i - 1]!, cur = bands[i]!;
    if ((prev.to ?? Infinity) > (cur.from ?? -Infinity)) out.push(at(r, 'temperature_band', cur.id, 'error', `overlaps temperature band "${prev.id}"`));
  }
  return out;
};

/**
 * Schedules: blocks inside the day, weekday ids real, no overlaps on any day.
 * NPCs: every place their schedule names must be reachable from their home
 * along known locations, or they would be stranded.
 */
const schedules: Check = (r) => {
  const out: ContentIssue[] = [];
  const cals = r.list('calendar');
  const weekdays = new Set(cals.flatMap((c) => c.weekdays.map((w) => w.id)));
  const hoursPerDay = Math.min(...cals.map((c) => c.hours_per_day));
  for (const s of r.list('schedule')) {
    s.blocks.forEach((b, i) => {
      if (b.from >= b.to) out.push(at(r, 'schedule', s.id, 'error', `blocks.${i}: from (${b.from}) must be before to (${b.to})`));
      if (b.to > hoursPerDay) out.push(at(r, 'schedule', s.id, 'error', `blocks.${i}: ends after hour ${hoursPerDay}`));
      for (const d of b.days ?? []) if (!weekdays.has(d)) out.push(at(r, 'schedule', s.id, 'error', `blocks.${i}: unknown weekday "${d}"`));
    });
    for (const day of weekdays) {
      const blocks = s.blocks.map((b, i) => ({ ...b, i })).filter((b) => !b.days || b.days.includes(day)).sort((a, b) => a.from - b.from);
      for (let k = 1; k < blocks.length; k++) {
        if (blocks[k]!.from < blocks[k - 1]!.to) { out.push(at(r, 'schedule', s.id, 'error', `blocks ${blocks[k - 1]!.i} and ${blocks[k]!.i} overlap on ${day}`)); break; }
      }
    }
  }
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => adj.set(a, [...(adj.get(a) ?? []), b]);
  for (const loc of r.list('location')) for (const c of loc.connections) { if (r.get('location', c.to)?.known_by_default && loc.known_by_default) { add(loc.id, c.to); if (c.bidirectional) add(c.to, loc.id); } }
  for (const npc of r.list('npc')) {
    const sched = r.get('schedule', npc.schedule);
    if (!sched) continue;
    const reached = new Set<string>([npc.home]);
    const stack = [npc.home];
    while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!reached.has(n)) { reached.add(n); stack.push(n); }
    for (const place of [...sched.blocks.map((b) => b.location), sched.default.location]) {
      const id = place === 'home' ? npc.home : place;
      if (!reached.has(id)) out.push(at(r, 'npc', npc.id, 'error', `schedule sends them to "${id}", which is not reachable from their home "${npc.home}"`));
    }
  }
  return out;
};

/**
 * Character content: presets must be legal point buys; species modifiers are
 * trade-offs (each within ±2, total at most +2) so no people is simply better;
 * backgrounds list distinct skills.
 */
const characters: Check = (r) => {
  const out: ContentIssue[] = [];
  for (const p of r.list('attribute_preset')) {
    const problem = checkPointBuy(p.scores);
    if (problem) out.push(at(r, 'attribute_preset', p.id, 'error', problem));
  }
  for (const s of r.list('species')) {
    const mods = Object.values(s.attribute_modifiers) as number[];
    if (mods.some((m) => Math.abs(m) > 2)) out.push(at(r, 'species', s.id, 'error', 'attribute modifiers must be within ±2'));
    if (mods.reduce((a, b) => a + b, 0) > 2) out.push(at(r, 'species', s.id, 'error', 'attribute modifiers may total at most +2 — give strengths a cost'));
  }
  for (const b of r.list('background')) {
    if (new Set(b.skills).size !== b.skills.length) out.push(at(r, 'background', b.id, 'error', 'lists a skill twice'));
  }
  return out;
};

/**
 * Story integrity: quest stages and story history (`seen`) named anywhere must
 * exist, and flags set by stories must be owned by the story module (only it
 * may write them).
 */
const story: Check = (r) => {
  const out: ContentIssue[] = [];
  const where = (type: 'dialogue' | 'story_event' | 'quest', id: string) => { const e = r.entry(type, id); return { pack: e?.pack ?? '?', path: e?.path ?? '?' }; };
  const seenOk = (k: string): boolean => {
    const [head, node, choice] = k.split(':');
    if (!head) return false;
    if (r.get('story_event', head)) return node === undefined;
    const d = r.get('dialogue', head);
    if (!d) return false;
    if (node === undefined) return true;
    const n = d.nodes[node];
    if (!n) return false;
    return choice === undefined || !!n.choices?.some((c) => c.id === choice);
  };
  for (const type of ['dialogue', 'story_event', 'quest'] as const) {
    for (const def of r.list(type)) {
      const { conditions, effects } = storyParts(def);
      const bad = (message: string) => out.push({ severity: 'error', ...where(type, def.id), message: `${type} "${def.id}": ${message}` });
      for (const c of conditions) {
        if ('seen' in c && !seenOk(c.seen)) bad(`condition refers to unknown story history "${c.seen}"`);
        if ('quest' in c && c.stage && !r.get('quest', c.quest)?.stages.some((s) => s.id === c.stage)) bad(`quest "${c.quest}" has no stage "${c.stage}"`);
      }
      for (const e of effects) {
        if ('quest_stage' in e && !r.get('quest', e.quest_stage.quest)?.stages.some((s) => s.id === e.quest_stage.stage)) bad(`quest "${e.quest_stage.quest}" has no stage "${e.quest_stage.stage}"`);
        const flag = 'set_flag' in e ? e.set_flag.flag : 'add_flag' in e ? e.add_flag.flag : null;
        const fdef = flag ? r.get('flag', flag) : undefined;
        if (fdef && fdef.owner !== 'story') bad(`flag "${flag}" is owned by "${fdef.owner}"; stories may only set flags owned by "story"`);
      }
    }
  }
  return out;
};

/** Romance is for adults only: anyone open to it must be explicitly adult and at least 18. */
const romanceAdults: Check = (r) => r.list('npc').filter((n) => (n.romance?.open || n.romance?.with_npcs) && (!n.adult || n.age < 18))
  .map((n) => at(r, 'npc', n.id, 'error', `npc "${n.id}" is open to romance but is not explicitly an adult of 18 or more`));

export const REGISTRY_CHECKS: readonly Check[] = [parentCycles, travelEdges, reachability, ruleValues, climates, schedules, characters, story, romanceAdults];
