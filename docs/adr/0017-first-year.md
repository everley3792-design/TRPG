# ADR-0017 — The first year: a writing pipeline, chance happenings, pressure, and adult content

Date: 2026-11-30 · Status: Accepted

**Content volume is the product, so writing gets its own format.** Story content
is authored in `.scene` files (`content-src/scenes/`), Traditional Chinese
first, English optional per line (`中文 || English`), compiled by `npm run
scenes` into ordinary dialogue, story_event and quest definitions plus two
string tables in `content/core/scenes/`. The compiler is pure
(`content/scene-script.ts`), unit-tested, and its output goes through the same
validation and analysis as hand-written JSON. Text without English shows the
Chinese until translated; `docs/TRANSLATION_TODO.md` lists every such key, so
"English later" is tracked, not forgotten. `npm run check` compiles scenes
first, so the generated files can never drift from their source.

**Chance happenings.** A story event may be `pool: random` with a `weight`.
Each hour, after scripted events, the story module may draw one: weighted
among those whose place, time and conditions fit, never twice inside three
hours, at a rate set by the world rule `rule.story.event_rate` (off, rare,
normal, often), seeded like every other roll. Scripted test playthroughs turn
the rule off; random events have their own tests.

**Pressure without cruelty.** A `wellbeing` module keeps the player's stress
(0–100, starting at 25, drifting back to it): failure, fees, eviction,
heartbreak and hunger raise it; sleep, friends, dates, baths, rest and passing
exams lower it. At 70 the player is strained (−1 to checks), at 90
overwhelmed (−2, tiring faster). Stories read and move it. Tuition gives the
economy teeth: 180 copper a term from the second term, halved or waived for
good grades, the first covered by a bursary; unpaid past day 10 bars classes
and exams until paid. The game never punishes with sexual content — pressure
comes from the life the player is living.

**Adult content (decided with the player's brief).** Fifteen romanceable
women, all adult, all by consent, with boundaries the kernel enforces
(ADR-0014). At the `mature` setting each partner has her own intimate
evening scene: written to be natural and sensual — desire, kissing, touch,
undressing, the morning after — with an explicit consent beat in every
scene (the player asks; she answers in her own words; "just hold me tonight"
is always offered) and the act itself fading out. No explicit sexual
description, no non-consent, no coercion, nothing involving minors; the
Degrees of Lewdity mechanics built on victimisation are deliberately not
adopted.

**Smaller decisions.** Character creation needs no typing (names chosen per
people, or rolled); a module may open a scene directly (`story.scene`);
quests re-evaluate after the life events they now depend on; NPCs who share a
rented home pay half the rent and carry a `roommate` tie.
