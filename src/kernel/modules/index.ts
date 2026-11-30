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
import { partyModule } from './party/party.module';
import { romanceModule } from './romance/romance.module';
import { factionsModule } from './factions/factions.module';
import { ecosystemModule } from './ecosystem/ecosystem.module';
import { academyModule } from './academy/academy.module';
import { workModule } from './work/work.module';
import { housingModule } from './housing/housing.module';
import { craftingModule } from './crafting/crafting.module';
import { farmingModule } from './farming/farming.module';
import { gatheringModule } from './gathering/gathering.module';
import { shopsModule } from './shops/shops.module';
import { hooksModule } from './hooks/hooks.module';
import { magicModule } from './magic/magic.module';
import { wellbeingModule } from './wellbeing/wellbeing.module';
import { needsModule } from './needs/needs.module';
import { npcsModule } from './npcs/npcs.module';
import { rulesModule } from './rules/rules.module';
import { createSessionModule } from './session/session.module';
import { weatherModule } from './weather/weather.module';
import { worldModule } from './world/world.module';

/** All gameplay modules in this build. Order is resolved from dependsOn. */
export function coreModules(opts: { gameVersion: string; now: () => Date }): GameModule[] {
  return [createSessionModule(opts), clockModule, flagsModule, worldModule, rulesModule, needsModule, activitiesModule, weatherModule, npcsModule, characterModule, diceModule, inventoryModule, shopsModule, conditionsModule, combatModule, knowledgeModule, memoryModule, relationshipsModule, socialModule, factionsModule, ecosystemModule, storyModule, academyModule, workModule, housingModule, craftingModule, farmingModule, gatheringModule, partyModule, romanceModule, magicModule, wellbeingModule, hooksModule];
}
