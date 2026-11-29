# ADR-0009 — D20 resolution, character creation and skill progression

Date: 2026-11-29 · Status: Accepted

**Resolution.** `d20 + attribute modifier + proficiency bonus + situational`
against a DC. Five bands by margin: ≥ +10 critical success, ≥ 0 success,
≥ −3 partial, ≥ −9 failure, else critical failure. A natural 20 / 1 shifts the
band by **one** step — luck matters, but cannot turn a hopeless attempt into a
triumph or a trivial one into a disaster (GDD 5.5). Advantage/disadvantage roll
two dice and cancel each other. Opposed (ties to the defender), group (half
must succeed) and extended checks are pure functions in `core/d20.ts`.

**Proficiency.** Levels 0–5 (untrained → master) add +0/+1/+2/+4/+6/+8. The
steeper top end makes expertise matter against high DCs.

**Point buy.** All six attributes start at 8; budget 25; raising to 9–12 costs
1 per point, 13–14 cost 2, 15 costs 3; maximum 15 before species modifiers.
25 admits both the specialist spread (15/14/13/8/8/8) and the all-rounder
(six 12s, 24 points). Species modifiers are trade-offs: each within ±2, total
at most +2 (content check), so no people is simply better.

**Progression.** Skills advance only through practice: activities grant
experience per hour, scaled by the check outcome (×1.5 / 1 / 0.6 / 0.3 / 0.1 —
failure still teaches). Thresholds 60 / 200 / 500 / 1100 / 2300. **Self-study
stops at Proficient (level 3)**; Expert and Master require instruction
(courses and mentors, Phase 5). Experience beyond the cap is not banked.

**Adulthood.** Player characters are women and legal adults: the player
confirms adulthood explicitly, and age must lie within the species' player
range (≥ 18 and ≥ biological maturity). Legal adulthood is stored, never
inferred.

**Transparency.** Every check returns and publishes its full breakdown
(`dice.rolled`); the UI shows it with a skippable animation (reduced motion:
none).
