import { useProgressionStore } from '../store/progressionStore'
import { useEffect } from 'react'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { useAttackerStore, useDefenderStore, isFlashFireCarried } from '@/presentation/store/pokemonStore'
import { useFieldStore } from '@/presentation/store/fieldStore'
import { useResultStore } from '@/presentation/store/resultStore'
import { createDefaultBattleField } from '@/domain/models/BattleField'

export function useDamageCalc() {
  const attacker = useAttackerStore()
  const defender = useDefenderStore()
  const attackerStartHp = useProgressionStore(s => s.attackerStartHp)
  const defenderStartHp = useProgressionStore(s => s.defenderStartHp)
  const field = useFieldStore()
  const setResults = useResultStore(s => s.setResults)
  // もらいびの引き継ぎ（メガ後で特性がもらいびでないときだけ true）
  const attackerFlashFireCarried = isFlashFireCarried(attacker)

  useEffect(() => {
    if (!attacker.pokemonId || !defender.pokemonId) {
      setResults([])
      return
    }

    setResults(calculateMoveResults({
      attackerStartHp, defenderStartHp,
      attacker: {
        moveInputs: attacker.moveInputs,
        baseStats: attacker.baseStats,
        types: attacker.types,
        sp: attacker.sp,
        statNatures: attacker.statNatures,
        abilityName: attacker.effectiveAbility,
        itemName: attacker.itemName,
        speciesName: attacker.pokemonName,
        ranks: attacker.ranks,
        status: attacker.status,
        abilityActivated: attacker.abilityActivated,
        supremeOverlordBoost: attacker.supremeOverlordBoost,
        proteanType: attacker.proteanType,
        proteanStab: attacker.proteanStab,
        weight: attacker.weight,
        chargeActive: attacker.chargeActive,
        flashFireBoosted: attackerFlashFireCarried,
        metronomeMultiplier: attacker.metronomeMultiplier,
        moves: attacker.moves,
        movePowers: attacker.movePowers,
      },
      defender: {
        baseStats: defender.baseStats,
        types: defender.types,
        sp: defender.sp,
        statNatures: defender.statNatures,
        abilityName: defender.effectiveAbility,
        itemName: defender.itemName,
        ranks: defender.ranks,
        status: defender.status,
        abilityActivated: defender.abilityActivated,
        proteanType: defender.proteanType,
        weight: defender.weight,
        grounded: defender.grounded,
        glaiveRushVulnerable: defender.glaiveRushVulnerable,
      },
      field: {
        weather: field.weather,
        terrain: field.terrain,
        isReflect: field.isReflect,
        isLightScreen: field.isLightScreen,
        isAuroraVeil: field.isAuroraVeil,
        isTrickRoom: field.isTrickRoom,
        isAttackerTailwind: field.isAttackerTailwind,
        isDefenderTailwind: field.isDefenderTailwind,
        isGravity: field.isGravity,
      },
    }))
  }, [
    attackerStartHp, defenderStartHp, attacker.moveInputs,
    attacker.pokemonId, attacker.pokemonName, attacker.baseStats, attacker.types, attacker.weight,
    attacker.sp, attacker.statNatures,
    attacker.effectiveAbility, attacker.itemName, attacker.moves, attacker.movePowers,
    attacker.ranks, attacker.status, attacker.abilityActivated, attacker.supremeOverlordBoost, attacker.proteanType, attacker.proteanStab,
    attacker.chargeActive, attacker.metronomeMultiplier,
    attackerFlashFireCarried,
    defender.pokemonId, defender.baseStats, defender.types, defender.weight,
    defender.sp, defender.statNatures,
    defender.effectiveAbility, defender.itemName,
    defender.ranks, defender.status, defender.abilityActivated, defender.proteanType,
    defender.grounded, defender.glaiveRushVulnerable,
    field.weather, field.terrain,
    field.isReflect, field.isLightScreen, field.isAuroraVeil, field.isTrickRoom, field.isGravity, field.isDefenderTailwind, field.isAttackerTailwind,
    setResults,
  ])
}

// re-export for convenience
export { createDefaultBattleField }
