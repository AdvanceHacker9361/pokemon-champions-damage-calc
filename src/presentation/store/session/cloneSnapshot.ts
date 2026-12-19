import type { SessionSnapshot } from './types'
import { clonePokemonSnapshot, clonePokemonTabsSnapshot } from './clonePokemon'
import { cloneProgressionSnapshot } from './cloneProgression'

/** SessionSnapshot 全体の深いコピー */
export function cloneSnapshot(snap: SessionSnapshot): SessionSnapshot {
  return {
    attacker: clonePokemonSnapshot(snap.attacker),
    defender: clonePokemonSnapshot(snap.defender),
    field: { ...snap.field },
    progression: cloneProgressionSnapshot(snap.progression),
    attackerTabs: snap.attackerTabs ? clonePokemonTabsSnapshot(snap.attackerTabs) : undefined,
    defenderTabs: snap.defenderTabs ? clonePokemonTabsSnapshot(snap.defenderTabs) : undefined,
  }
}
