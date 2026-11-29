import type { GameModule } from '../runtime';
import { clockModule } from './clock/clock.module';
import { flagsModule } from './flags/flags.module';
import { createSessionModule } from './session/session.module';
import { worldModule } from './world/world.module';

/** All gameplay modules in this build. Order is resolved from dependsOn. */
export function coreModules(opts: { gameVersion: string; now: () => Date }): GameModule[] {
  return [createSessionModule(opts), clockModule, flagsModule, worldModule];
}
