import { expect } from 'vitest'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useProgressionStore, type AttackPayload } from '@/presentation/store/progressionStore'
import { calculateHP } from '@/domain/calculators/StatCalculator'

/** 攻撃側 HP=100 / 防御側 HP=200 になる種族値（SP=0, Lv50, IV31） */
export const DEFENDER_MAX_HP = 200
export const ATTACKER_MAX_HP = 100

export function setupPokemon() {
  useAttackerStore.getState().setPokemon(445)
  useDefenderStore.getState().setPokemon(445)
  useAttackerStore.setState({ baseStats: { hp: 25, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 } })
  useDefenderStore.setState({ baseStats: { hp: 125, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 } })
  expect(calculateHP(useDefenderStore.getState().baseStats.hp, useDefenderStore.getState().sp.hp)).toBe(DEFENDER_MAX_HP)
}

export function resetTimelineStores() {
  useProgressionStore.getState().clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
}

export function attackPayload(label = 'テスト与ダメ', rolls: number[] = [30], usages = 1): AttackPayload {
  return {
    label,
    rolls, rawRolls: rolls, usages,
    minDmg: Math.min(...rolls), maxDmg: Math.max(...rolls),
    rawMin: Math.min(...rolls), rawMax: Math.max(...rolls),
    defenderMaxHp: DEFENDER_MAX_HP, hadMultiscale: false,
    critRolls: rolls, rawCritRolls: rolls,
    critMin: Math.min(...rolls), critMax: Math.max(...rolls),
    rawCritMin: Math.min(...rolls), rawCritMax: Math.max(...rolls),
    critChance: 0, isForcedCrit: false,
  }
}
