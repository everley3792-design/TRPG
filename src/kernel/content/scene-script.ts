/**
 * Scene script — the authoring format for story content (Chinese first, English
 * optional), compiled to ordinary dialogue / story_event / quest definitions and
 * string tables. Pure: no file access (scripts/build-scenes.ts does the I/O).
 *
 *   // a comment
 *   @dialogue dialogue.ceremony.hall        a conversation
 *   npc: npc.hollis_brann                   header lines (before the first node)
 *   offer: 參加典禮 || Attend the ceremony    offer_if: {json}  offer_priority: 10  offer_once: true
 *
 *   == hall                                 a node
 *   speaker: narrator | npc | player
 *   中文段落……(several lines join with a line break)
 *   en: English paragraph…                  optional
 *   do: {effect} | [effects]                repeatable
 *   -> next   |   end
 *   * sit 坐到前排 || Sit at the front        a choice (id, 中文 || English)
 *     if: {condition}   locked: true   once: true   do: {effect}
 *     check: cha skill.persuasion 12 success_node failure_node [label.key]
 *     branch: {condition} -> node
 *     chronicle: 中文 || English
 *     -> node
 *
 *   @event story_event.x                    trigger: hour|arrive|start|victory   location:  encounter:
 *   when: {condition}  chance: 0.3  priority: 2  once: false  cooldown: 3  wakes: true
 *   pool: random  weight: 2                 (random events: see story module)
 *   dialogue: dialogue.x   |   text: 中文 || English   do: {effect}
 *
 *   @quest quest.x                          name: / summary: / complete: / fail: 中文 || English
 *   giver: npc.x  category: side  reward: {effect}  fail_if: {condition}
 *   -- stage_id 中文日誌 || English journal
 *   objective o1 中文 || English :: {condition}
 *
 * Text keys follow the core conventions: `<id>.<node>`, `<id>.<node>.<choice>`,
 * `<id>.offer`, `<event>.text`, `<quest>.name` … so compiled content reads like hand-made.
 */
export interface CompiledScenes {
  dialogue: Record<string, unknown>[];
  story_event: Record<string, unknown>[];
  quest: Record<string, unknown>[];
  /** key → [zh-Hant, en or null when not yet translated] */
  strings: Record<string, [string, string | null]>;
  errors: string[];
}

type Block = { kind: 'dialogue' | 'event' | 'quest'; id: string; line: number; lines: { n: number; text: string }[] };

const KEYED = /^([a-z_]+):\s*(.*)$/;
const bilingual = (s: string): [string, string | null] => {
  const i = s.indexOf('||');
  return i < 0 ? [s.trim(), null] : [s.slice(0, i).trim(), s.slice(i + 2).trim() || null];
};

export function compileScenes(source: string, file = 'scene'): CompiledScenes {
  const out: CompiledScenes = { dialogue: [], story_event: [], quest: [], strings: {}, errors: [] };
  const err = (n: number, msg: string) => out.errors.push(`${file}:${n}: ${msg}`);
  const str = (key: string, zh: string, en: string | null, n: number) => {
    if (!zh) { err(n, `empty text for ${key}`); return key; }
    const prev = out.strings[key];
    if (prev && (prev[0] !== zh || prev[1] !== en)) err(n, `text key ${key} defined twice`);
    out.strings[key] = [zh, en];
    return key;
  };
  const json = (raw: string, n: number): unknown => {
    try { return JSON.parse(raw); } catch (e) { err(n, `bad JSON: ${raw.slice(0, 60)}`); return undefined; }
  };
  const effects = (raw: string, n: number): unknown[] => { const v = json(raw, n); return v === undefined ? [] : Array.isArray(v) ? v : [v]; };

  // Split into blocks.
  const blocks: Block[] = [];
  source.split(/\r?\n/).forEach((text, i) => {
    const n = i + 1;
    const t = text.replace(/\s+$/, '');
    if (!t.trim() || t.trim().startsWith('//')) { blocks.at(-1)?.lines.push({ n, text: '' }); return; }
    const head = /^@(dialogue|event|quest)\s+(\S+)\s*$/.exec(t.trim());
    if (head) { blocks.push({ kind: head[1] as Block['kind'], id: head[2]!, line: n, lines: [] }); return; }
    const b = blocks.at(-1);
    if (!b) { err(n, 'text before the first @dialogue / @event / @quest'); return; }
    b.lines.push({ n, text: t });
  });

  for (const b of blocks) {
    if (b.kind === 'dialogue') dialogue(b);
    else if (b.kind === 'event') event(b);
    else quest(b);
  }
  return out;

  function dialogue(b: Block): void {
    const d: Record<string, unknown> = { id: b.id };
    const nodes: Record<string, Record<string, unknown>> = {};
    let node: { id: string; n: Record<string, unknown>; zh: string[]; en: string[] } | null = null;
    let choice: Record<string, unknown> | null = null;
    let offer: Record<string, unknown> | null = null;
    const flush = () => {
      if (!node) return;
      if (node.zh.length) node.n['text_key'] = str(`${b.id}.${node.id}`, node.zh.join('\n'), node.en.length ? node.en.join('\n') : null, b.line);
      else err(b.line, `node ${node.id} of ${b.id} has no text`);
      nodes[node.id] = { ...(node.n['speaker'] ? { speaker: node.n['speaker'] } : {}), text_key: node.n['text_key'], ...Object.fromEntries(Object.entries(node.n).filter(([k]) => k !== 'speaker' && k !== 'text_key')) };
    };
    for (const { n, text } of b.lines) {
      if (!text) continue;
      const indented = /^\s+/.test(text);
      const t = text.trim();
      const nodeHead = /^==\s*([a-z][a-z0-9_]*)\s*$/.exec(t);
      if (nodeHead) { flush(); node = { id: nodeHead[1]!, n: {}, zh: [], en: [] }; choice = null; if (!d['start']) d['start'] = node.id; continue; }
      if (!node) {
        const kv = KEYED.exec(t);
        if (!kv) { err(n, `expected a header line or "== node" in ${b.id}`); continue; }
        const [, k, v] = kv as unknown as [string, string, string];
        if (k === 'npc') d['npc'] = v;
        else if (k === 'offer') { const [zh, en] = bilingual(v); offer = { ...(offer ?? {}), label_key: str(`${b.id}.offer`, zh, en, n) }; }
        else if (k === 'offer_if') offer = { ...(offer ?? {}), conditions: json(v, n) };
        else if (k === 'offer_priority') offer = { ...(offer ?? {}), priority: Number(v) };
        else if (k === 'offer_once') offer = { ...(offer ?? {}), once: v === 'true' };
        else err(n, `unknown dialogue header "${k}"`);
        continue;
      }
      const choiceHead = /^\*\s+([a-z][a-z0-9_]*)\s+(.+)$/.exec(t);
      if (choiceHead && !indented) {
        const [zh, en] = bilingual(choiceHead[2]!);
        choice = { id: choiceHead[1], text_key: str(`${b.id}.${node.id}.${choiceHead[1]}`, zh, en, n) };
        ((node.n['choices'] ??= []) as unknown[]).push(choice);
        continue;
      }
      const target = choice && indented ? choice : node.n;
      if (t === 'end') { if (target === node.n) node.n['end'] = true; else err(n, '"end" belongs to a node, not a choice'); continue; }
      const arrow = /^->\s*([a-z][a-z0-9_]*)$/.exec(t);
      if (arrow) { target['next'] = arrow[1]; continue; }
      const kv = KEYED.exec(t);
      if (kv && ['speaker', 'en', 'do', 'if', 'locked', 'once', 'check', 'branch', 'chronicle'].includes(kv[1]!)) {
        const [, k, v] = kv as unknown as [string, string, string];
        if (k === 'speaker') node.n['speaker'] = v;
        else if (k === 'en') node.en.push(v);
        else if (k === 'do') target['effects'] = [...((target['effects'] as unknown[]) ?? []), ...effects(v, n)];
        else if (k === 'if' && choice && indented) choice['conditions'] = json(v, n);
        else if (k === 'locked' && choice && indented) choice['show_locked'] = v === 'true';
        else if (k === 'once' && choice && indented) choice['once'] = v === 'true';
        else if (k === 'check' && choice && indented) {
          const p = v.split(/\s+/);
          if (p.length < 4) { err(n, 'check: attribute [skill] dc success failure [label]'); continue; }
          const hasSkill = p[1]!.startsWith('skill.');
          const [attr, skill, dc, success, failure, label] = hasSkill ? p : [p[0], undefined, p[1], p[2], p[3], p[4]];
          choice['check'] = { attribute: attr, ...(skill ? { skill } : {}), dc: Number(dc), label_key: label ?? 'story.check.examine', success, failure };
        } else if (k === 'branch' && choice && indented) {
          const m = /^(.*)->\s*([a-z][a-z0-9_]*)$/.exec(v);
          if (!m) { err(n, 'branch: {condition} -> node'); continue; }
          ((choice['branches'] ??= []) as unknown[]).push({ if: json(m[1]!.trim(), n), next: m[2] });
        } else if (k === 'chronicle' && choice && indented) {
          const [zh, en] = bilingual(v);
          choice['chronicle_key'] = str(`${b.id}.${node.id}.${choice['id']}.chronicle`, zh, en, n);
        } else err(n, `"${k}" does not belong here`);
        continue;
      }
      if (indented && choice) { err(n, `unrecognised choice line: ${t.slice(0, 40)}`); continue; }
      choice = null;
      node.zh.push(t);
    }
    flush();
    if (offer) d['offer'] = offer;
    d['nodes'] = nodes;
    out.dialogue.push(d);
  }

  function event(b: Block): void {
    const e: Record<string, unknown> = { id: b.id };
    for (const { n, text } of b.lines) {
      if (!text) continue;
      const kv = KEYED.exec(text.trim());
      if (!kv) { err(n, `expected "key: value" in event ${b.id}`); continue; }
      const [, k, v] = kv as unknown as [string, string, string];
      if (['trigger', 'location', 'encounter', 'dialogue', 'pool'].includes(k)) e[k] = v;
      else if (k === 'when') e['conditions'] = json(v, n);
      else if (['chance', 'priority', 'weight'].includes(k)) e[k] = Number(v);
      else if (k === 'cooldown') e['cooldown_days'] = Number(v);
      else if (k === 'once' || k === 'wakes') e[k] = v === 'true';
      else if (k === 'text') { const [zh, en] = bilingual(v); e['text_key'] = str(`${b.id}.text`, zh, en, n); }
      else if (k === 'do') e['effects'] = [...((e['effects'] as unknown[]) ?? []), ...effects(v, n)];
      else err(n, `unknown event field "${k}"`);
    }
    out.story_event.push(e);
  }

  function quest(b: Block): void {
    const q: Record<string, unknown> = { id: b.id, stages: [] };
    let stage: Record<string, unknown> | null = null;
    for (const { n, text } of b.lines) {
      if (!text) continue;
      const t = text.trim();
      const st = /^--\s*([a-z][a-z0-9_]*)\s+(.+)$/.exec(t);
      if (st) {
        const [zh, en] = bilingual(st[2]!);
        stage = { id: st[1], journal_key: str(`${b.id}.${st[1]}`, zh, en, n), objectives: [] };
        (q['stages'] as unknown[]).push(stage);
        continue;
      }
      const ob = /^objective\s+([a-z][a-z0-9_]*)\s+(.+?)\s*::\s*(\{.*\})$/.exec(t);
      if (ob) {
        if (!stage) { err(n, 'objective before any "-- stage"'); continue; }
        const [zh, en] = bilingual(ob[2]!);
        (stage['objectives'] as unknown[]).push({ id: ob[1], text_key: str(`${b.id}.o.${ob[1]}`, zh, en, n), condition: json(ob[3]!, n) });
        continue;
      }
      const kv = KEYED.exec(t);
      if (!kv) { err(n, `expected a quest line in ${b.id}`); continue; }
      const [, k, v] = kv as unknown as [string, string, string];
      const textField: Record<string, string> = { name: 'name_key', summary: 'summary_key', complete: 'completion_key', fail: 'failure_key' };
      if (textField[k]) { const [zh, en] = bilingual(v); q[textField[k]!] = str(`${b.id}.${k === 'complete' ? 'done' : k}`, zh, en, n); }
      else if (k === 'giver' || k === 'category') q[k] = v;
      else if (k === 'reward') q['on_complete'] = [...((q['on_complete'] as unknown[]) ?? []), ...effects(v, n)];
      else if (k === 'on_fail') q['on_fail'] = [...((q['on_fail'] as unknown[]) ?? []), ...effects(v, n)];
      else if (k === 'fail_if') q['fail_if'] = json(v, n);
      else err(n, `unknown quest field "${k}"`);
    }
    out.quest.push(q);
  }
}
