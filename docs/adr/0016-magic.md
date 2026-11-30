# ADR-0016 — Magic: one wellspring, one shaping check, content-defined spells

Date: 2026-11-30 · Status: Accepted

**Spells and disciplines are content** (`spell`, `discipline`), with the brief's
spell fields (Part 6.4): level, prerequisites and upgrade path, mana and
stamina cost, casting time, range, target, duration, concentration, cooldown,
components, DC, resistance, effects, environment, backlash. Effects are a
small closed set — damage, heal, condition, summon, cleanse, drain, and story
effects outside fights — so every spell is checked at load and a mod can add
disciplines and spells without code.

**One resource.** A single wellspring (mana), derived from level and the best
casting attribute, refilled by time (more asleep, more where aether is thick).
No separate concentration pool, no ritual materials economy beyond optional
components: the brief lists many resources; one honest resource plus
components, stamina and cooldowns covers the cases without a second bar to
manage on a phone.

**One check.** Casting is the same transparent D20 check as everything else
(ADR-0009), with the discipline's attribute and skill. Outcome bands decide
strength (critical ×1.5 with double dice, success ×1, partial ×½) and price
(failure loses half the mana; critical failure the full cost, extra burn and
backlash). Players see the roll, the DC and every modifier, including place,
weather and focus.

**Ownership.** `magic` owns `mana` and `spell_cooldowns` (schema 13): spending,
regeneration, exhaustion, corruption, learning (`spell:<id>` knowledge), study
and out-of-combat effects. `combat` keeps HP and conditions inside a fight, so a
cast in combat is `combat.act { cast }` → `magic.channel` (spend, roll, price)
→ combat applies damage, healing, conditions, summons and concentration.
Summons are allies whose stat block is an `enemy` definition and who vanish
when the fight ends.

**Risk is contextual.** Weather hinders elemental fire, aether places help,
backlash scales with level, necromancy corrupts (pallor at 5, fading one a
week). Nothing is hidden: the spellbook lists cost, reach, target, duration,
concentration, resistance, components, DC and backlash for every spell.

**Learning follows the fiction.** Courses teach through core *hooks* (ADR-0015)
on attendance and exam results — the first use of hooks by the game itself;
books by study checks with real prerequisites; mentors and research through
story effects.

**Balance, measured (40 fights each, level-1 scholar unless noted):** training
construct 8 % with a weapon, 73 % with Arcane Bolt; glass moths 15 % / 70 %;
ash wraith at level 3: 0 % with a weapon (it shrugs off steel), 63 % with
Arcane Bolt, 40 % with Frost Bind. Magic is the scholar's way to fight, limited
by the wellspring.
