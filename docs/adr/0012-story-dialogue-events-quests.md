# ADR-0012 — The narrative layer: dialogue, story events, quests, chronicle

Date: 2026-11-29 · Status: Accepted

**One owner.** Dialogue, story events and quests are one module (`story`),
because they are one machine: a choice advances a quest whose new stage makes
an event eligible whose scene is a dialogue — inside one action, with one
condition evaluator and one effect executor. It owns `story_meta`,
`story_conversation`, `story_seen`, `quests`, `quest_objectives`, `chronicle`,
and changes everything else through the owners (flags it owns, regard, ties,
items, money, knowledge, memories, needs, practice, experience, time, fights).
Content flags that stories set must be declared with owner `story`; the
loader rejects a story that tries to set anyone else's.

**Content is data, checked when loaded.** Conditions (all/any/not, flags,
quest status and stage, regard and stage, knowledge, items, money, hours,
weekday, days since the world began, place, region, who is present, places
visited, skill, attribute, need, story history with recency) and effects are
JSON. Dialogue graphs are validated on parse: every target exists, every node
is reachable, each node has exactly one way on (`next`, `choices` or `end`),
each choice exactly one (`next` or a `check`). Whole-registry checks reject
unknown story history (`seen` keys), unknown quest stages and foreign flags.

**Conversations block, scenes interrupt.** While a conversation lasts only
`story.*` player actions pass a gate. A scene that begins during an activity
or a journey stops it (the activity reports `stoppedEarly`, the journey
`interrupted`), exactly as an ambush does. Scenes started by events must be
answered; conversations the player started can be walked away from.

**Events are few, ordered and seeded.** Triggers: `start` (a new world),
`arrive` (a journey ends), `hour`. The first eligible event by priority whose
chance roll succeeds on the `story` stream fires; at most one per occasion;
`once`, `cooldown_days`, and never into a fight, another scene, or sleep
(unless `wakes`).

**Quests are conditions, not scripts.** A stage completes when its required
objectives hold; its effects apply and it moves to `next` (or the following
stage, or completion). Branching comes from choices (`quest_stage`,
`complete_quest`, `fail_quest`) and from `fail_if` / deadlines. Quests are
re-evaluated after anything that can change an objective; evaluation is
guarded against re-entry from its own effects' events.

**Consequences are recorded and felt.** The chronicle keeps quests begun and
ended, choices marked `chronicle_key`, events and notes; ambient life the
player witnesses (NPCs talking or quarrelling where they stand) is kept
briefly (300 entries). Consequences reach the simulation: regard, NPC
memories (and therefore gossip), social ties (a brokered peace removes a
rivalry, which changes where NPC–NPC feeling settles), money, items.

**Story items are bound.** Items marked `bound` cannot be sold, discarded or
given away; only stories take them.

**Tests stay focused.** A test pack overrides every core story event with a
condition that never holds (`quietStoryPack`), the same mod mechanism as the
calm-weather pack; story tests opt in. The save fixture script answers the
opening scene as a player would.
