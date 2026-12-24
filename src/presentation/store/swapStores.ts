import { useFieldStore } from './fieldStore'
import { useAttackerStore, useDefenderStore } from './pokemonStore'

/** 攻守交代 */
export function swapStores() {
  const field = useFieldStore.getState()
  useFieldStore.setState({ isAttackerTailwind: field.isDefenderTailwind, isDefenderTailwind: field.isAttackerTailwind })
  const a = useAttackerStore.getState()
  const d = useDefenderStore.getState()

  const pick = (s: typeof a) => ({
    pokemonId: s.pokemonId,
    pokemonName: s.pokemonName,
    statNatures: s.statNatures,
    sp: s.sp,
    abilityName: s.abilityName,
    itemName: s.itemName,
    isMega: s.isMega,
    canMega: s.canMega,
    availableMegas: s.availableMegas,
    megaKey: s.megaKey,
    isBlade: s.isBlade,
    isMighty: s.isMighty,
    ranks: s.ranks,
    status: s.status,
    abilityActivated: s.abilityActivated,
    proteanType: s.proteanType,
    proteanStab: s.proteanStab,
    moves: s.moves,
    moveInputs: s.moveInputs,
    movePowers: s.movePowers,
    supremeOverlordBoost: s.supremeOverlordBoost,
    focusEnergyActive: s.focusEnergyActive,
    chargeActive: s.chargeActive,
    metronomeMultiplier: s.metronomeMultiplier,
    grounded: s.grounded,
    glaiveRushVulnerable: s.glaiveRushVulnerable,
    roostActive: s.roostActive,
    burnedUp: s.burnedUp,
    doubleShocked: s.doubleShocked,
    battleBondTriggered: s.battleBondTriggered,
    battleBondApplied: s.battleBondApplied,
    flashFireBoosted: s.flashFireBoosted,
    baseStats: s.baseStats,
    types: s.types,
    weight: s.weight,
    effectiveAbility: s.effectiveAbility,
  })

  useAttackerStore.setState(pick(d))
  useDefenderStore.setState(pick(a))
}
