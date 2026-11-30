import { describe, expect, it } from 'vitest';
import { compileScenes } from '../../src/kernel/content/scene-script';
import { dialogueSchema, questSchema, storyEventSchema } from '../../src/kernel/content/story-schema';

const SRC = `
// 開學典禮
@dialogue dialogue.t.hall
npc: npc.hollis_brann
offer: 問問看 || Ask
offer_if: {"hours": [8, 20]}
offer_priority: 5

== hall
speaker: narrator
三百名新生擠在召集廳裡。
燈一盞盞亮起。
en: Three hundred new students crowd the hall.
do: {"meet": "npc.hollis_brann"}
* front 坐到前排 || Sit at the front
  if: {"money": 0}
  locked: true
  check: cha skill.persuasion 12 good bad
* back 坐到後排
  branch: {"money": 100} -> good
  chronicle: 你坐到了後排。 || You sat at the back.
  -> bad
== good
很好。
end
== bad
算了。
do: [{"stress": 5}]
end

@event story_event.t.rain
trigger: hour
pool: random
weight: 3
cooldown: 2
when: {"hours": [6, 22]}
text: 下起了雨。 || It starts to rain.
do: {"stress": -1}

@quest quest.t.q
name: 試煉 || A trial
summary: 一個測試。
giver: npc.hollis_brann
complete: 完成了。 || Done.
reward: {"experience": 10}
-- go 去吧。 || Go.
objective seen 看過大廳 || Saw the hall :: {"seen": "dialogue.t.hall"}
`;

describe('scene script', () => {
  const c = compileScenes(SRC, 't.scene');
  it('compiles dialogues, events and quests that the content schemas accept', () => {
    expect(c.errors).toEqual([]);
    const d = dialogueSchema.parse(c.dialogue[0]);
    expect(d.start).toBe('hall');
    expect(d.offer).toMatchObject({ label_key: 'dialogue.t.hall.offer', priority: 5 });
    expect(d.nodes['hall']!.choices!.map((x) => x.id)).toEqual(['front', 'back']);
    expect(d.nodes['hall']!.choices![0]!.check).toEqual({ attribute: 'cha', skill: 'skill.persuasion', dc: 12, label_key: 'story.check.examine', success: 'good', failure: 'bad' });
    expect(d.nodes['hall']!.choices![1]!.branches).toEqual([{ if: { money: 100 }, next: 'good' }]);
    expect(d.nodes['bad']!.effects).toEqual([{ stress: 5 }]);
    const e = storyEventSchema.parse(c.story_event[0]);
    expect(e).toMatchObject({ pool: 'random', weight: 3, cooldown_days: 2, text_key: 'story_event.t.rain.text' });
    const q = questSchema.parse(c.quest[0]);
    expect(q.stages[0]!.objectives[0]!.condition).toEqual({ seen: 'dialogue.t.hall' });
  });
  it('Chinese first: English optional, lines joined, keys by convention', () => {
    expect(c.strings['dialogue.t.hall.hall']).toEqual(['三百名新生擠在召集廳裡。\n燈一盞盞亮起。', 'Three hundred new students crowd the hall.']);
    expect(c.strings['dialogue.t.hall.hall.back']).toEqual(['坐到後排', null]);
    expect(c.strings['dialogue.t.hall.hall.back.chronicle']).toEqual(['你坐到了後排。', 'You sat at the back.']);
    expect(c.strings['quest.t.q.done']).toEqual(['完成了。', 'Done.']);
  });
  it('reports mistakes with file and line', () => {
    const bad = compileScenes('@dialogue dialogue.x\n== a\ndo: {nope}\n* c\n', 'bad.scene');
    expect(bad.errors.some((e) => /^bad\.scene:3: bad JSON/.test(e))).toBe(true);
    expect(compileScenes('hello', 'x.scene').errors[0]).toMatch(/before the first/);
  });
});
