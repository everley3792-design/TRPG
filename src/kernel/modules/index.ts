import type { GameModule } from '../runtime';
import { activitiesModule } from './activities/activities.module';
import { characterModule } from './character/character.module';
import { clockModule } from './clock/clock.module';
import { combatModule } from './combat/combat.module';
import { diceModule } from './dice/dice.module';
import { conditionsModule } from './conditions/conditions.module';
import { flagsModule } from './flags/flags.module';
import { inventoryModule } from './inventory/inventory.module';
import { knowledgeModule } from './knowledge/knowledge.module';
import { memoryModule } from './memory/memory.module';
import { relationshipsModule } from './relationships/relationships.module';
import { socialModule } from './social/social.module';
import { storyModule } from './story/story.module';
import { shopsModule } from './shops/shops.module';
import { needsModule } from './needs/needs.module';
import { npcsModule } from './npcs/npcs.module';
import { rulesModule } from './rules/rules.module';
import { createSessionModule } from './session/session.module';
import { weatherModule } from './weather/weather.module';
import { worldModule } from './world/world.module';

/** All gameplay modules in this build. Order is resolved from dependsOn. */
export function coreModules(opts: { gameVersion: string; now: () => Date }): GameModule[] {
  return [createSessionModule(opts), clockModule, flagsModule, worldModule, rulesModule, needsModule, activitiesModule, weatherModule, npcsModule, characterModule, diceModule, inventoryModule, shopsModule, conditionsModule, combatModule, knowledgeModule, memoryModule, relationshipsModule, socialModule, storyModule];
}
