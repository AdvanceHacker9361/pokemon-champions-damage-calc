import type { CalculateDamageInput } from './CalculateDamageUseCase'
import { calcKoProbability } from '@/domain/calculators/KoProbabilityCalc'
import { calcRollPercent, type DamageResult } from '@/domain/models/DamageResult'
import {
  wouldHalfBerryActivate,
  isProteanLike,
  resolveMoveTypeEffectiveness,
} from '@/domain/calculators/DamageCalculator'
import { resolveAttackerGrounded, resolveWeatherAwareMoveType } from '@/domain/calculators/MoveResolution'

const HP_FULL_ABILITIES = new Set(['マルチスケイル', 'ファントムガード'])

function clampRank(rank: number): number {
  return Math.max(-6, Math.min(6, rank))
}

function sumRolls(hitResults: DamageResult[]): DamageResult['rolls'] {
  const [first, ...rest] = hitResults
  const rolls: DamageResult['rolls'] = [...first.rolls]
  for (const hit of rest) {
    for (let i = 0; i < rolls.length; i++) rolls[i] += hit.rolls[i]
  }
  return rolls
}

export function createTotalResult(hitResults: DamageResult[]): DamageResult {
  const defenderMaxHp = hitResults[0].defenderMaxHp
  const rolls = sumRolls(hitResults)

  return {
    rolls,
    min: rolls[0],
    max: rolls[15],
    defenderMaxHp,
    percentMin: calcRollPercent(rolls[0], defenderMaxHp),
    percentMax: calcRollPercent(rolls[15], defenderMaxHp),
    koResult: calcKoProbability(Array.from(rolls), defenderMaxHp),
    // 段階威力型（トリプルアクセル等）は発ごとに威力が異なるため 1 発目の基本威力を代表値とする
    basePower: hitResults[0].basePower,
  }
}

// 初撃だけ有効な補正と、命中ごとに累積する防御ランクを分けて扱う。
export function prepareHitInputs(calcInput: CalculateDamageInput) {
  const { attacker, defender, move, field } = calcInput
  const defenderHadMultiscale =
    HP_FULL_ABILITIES.has(defender.abilityName) && defender.abilityActivated === true

  const defenderEffTypes =
    (isProteanLike(defender.abilityName) &&
     defender.abilityActivated &&
     defender.proteanType)
      ? [defender.proteanType]
      : defender.types
  const effectiveMoveType = resolveWeatherAwareMoveType({
    moveType: move.type,
    moveSpecial: move.special,
    weather: field.weather,
    terrain: field.terrain,
    attackerGrounded: resolveAttackerGrounded({
      types: attacker.types,
      ability: attacker.abilityName,
      item: attacker.itemName,
      isGravity: field.isGravity,
    }),
    attackerAbility: attacker.abilityName,
  })
  const typeEffForBerry = resolveMoveTypeEffectiveness(effectiveMoveType, move.special, defenderEffTypes)
  const halfBerryActive = wouldHalfBerryActivate(defender.itemName, effectiveMoveType, typeEffForBerry)

  const defenderWeakArmor =
    defender.abilityName === 'くだけるよろい' &&
    move.category === '物理'

  // 相手の ぼうぎょ で受ける技か（物理、またはサイコショック系の特殊技）。
  // ぼうぎょランクの変化がダメージに効くのはこの場合だけ
  const targetsDefense = move.category === '物理' || move.special === 'psyshock'

  const defenderStamina =
    defender.abilityName === 'じきゅうりょく' &&
    targetsDefense

  // みずがため: みず技を受けるたびに ぼうぎょ +2（ダメージ後に発動するため かたやぶり でも消えない）。
  // タイプは スキン特性・ウェザーボール等を反映した解決後のタイプで判定
  const defenderWaterCompaction =
    defender.abilityName === 'みずがため' &&
    effectiveMoveType === 'みず' &&
    targetsDefense

  const hasPerHitDefShift = defenderWeakArmor || defenderStamina || defenderWaterCompaction

  const subsequentInput: CalculateDamageInput = (defenderHadMultiscale || halfBerryActive)
    ? {
        ...calcInput,
        defender: {
          ...calcInput.defender,
          abilityActivated: defenderHadMultiscale ? false : calcInput.defender.abilityActivated,
        },
        skipHalfBerry: halfBerryActive ? true : undefined,
      }
    : calcInput

  function inputAt(index: number): CalculateDamageInput {
    if (index === 0) return calcInput
    if (!hasPerHitDefShift) return subsequentInput

    const delta = defenderWeakArmor ? -1 : defenderStamina ? 1 : 2
    const currentDef = defender.ranks.def ?? 0
    const def = clampRank(currentDef + delta * index)
    if (def === currentDef) return subsequentInput
    return {
      ...subsequentInput,
      defender: { ...subsequentInput.defender, ranks: { ...defender.ranks, def } },
    }
  }

  return {
    inputAt,
    hasPerHitDefShift,
    needsRawResult: defenderHadMultiscale || halfBerryActive || hasPerHitDefShift,
  }
}
