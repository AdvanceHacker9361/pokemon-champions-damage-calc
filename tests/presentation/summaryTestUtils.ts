import type { AttackPayload } from '@/presentation/store/progressionStore'
import { calcRollPercent, type DamageResult } from '@/domain/models/DamageResult'
import { calcKoProbability } from '@/domain/calculators/KoProbabilityCalc'

export const HP = 200

export function attackPayload(moveName: string, dmg = 60, usages = 1): AttackPayload {
  const rolls = Array(16).fill(dmg) as number[]
  return {
    label: `テスト ${moveName}`, moveName, rolls, rawRolls: rolls, usages,
    minDmg: dmg, maxDmg: dmg, rawMin: dmg, rawMax: dmg, defenderMaxHp: HP, hadMultiscale: false,
    critRolls: rolls, rawCritRolls: rolls, critMin: dmg, critMax: dmg, rawCritMin: dmg, rawCritMax: dmg,
    critChance: 0, isForcedCrit: false,
  }
}

export function makeResult(dmg = 60): DamageResult {
  const rolls = Array.from({ length: 16 }, () => dmg) as unknown as DamageResult['rolls']
  return {
    rolls, min: dmg, max: dmg, defenderMaxHp: HP,
    percentMin: calcRollPercent(dmg, HP), percentMax: calcRollPercent(dmg, HP),
    koResult: calcKoProbability(rolls as unknown as number[], HP),
  } as unknown as DamageResult
}
