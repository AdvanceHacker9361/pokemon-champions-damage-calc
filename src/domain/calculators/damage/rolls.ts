import type { TypeName, Weather } from '@/domain/models/Pokemon'
import type { DamageResult } from '@/domain/models/DamageResult'
import { resolveEffectiveWeather } from '@/domain/calculators/MoveResolution'
import type { DamageCalcInput } from './input'
import { isProteanLike, isProtectPiercingActive } from './abilities'
import { pokeRound, applyModifier4096, chainModifiers } from './modifiers'
import type { Matchup } from './matchup'
import { collectFinalMods } from './finalModifiers'

/**
 * タイプ相性倍率（0 / 0.25 / 0.5 / 1 / 2 / 4 …）を Showdown `modifyDamage` と同じ手順で掛ける。
 * 効果抜群は 1 段ごとに正確に ×2、いまひとつは 1 段ごとに `tr(damage / 2)`（切り捨て）。
 * 例: 0.25倍 = floor(floor(d/2)/2)。無効（0）は呼び出し側で 0 ダメージとして扱うためそのまま返す。
 */
function applyTypeEffectiveness(damage: number, typeEff: number): number {
  if (typeEff <= 0 || typeEff === 1) return damage
  const steps = Math.round(Math.log2(typeEff))
  let d = damage
  for (let i = 0; i < steps; i++) d *= 2
  for (let i = 0; i > steps; i--) d = Math.floor(d / 2)
  return d
}

function applyWeatherModifier(
  damage: number,
  moveType: TypeName,
  weather: Weather,
  _defenderAbility: string,
): number {
  if (weather === 'はれ') {
    if (moveType === 'ほのお') return pokeRound(damage * 1.5)
    if (moveType === 'みず')   return pokeRound(damage * 0.5)
  }
  if (weather === 'あめ') {
    if (moveType === 'みず')   return pokeRound(damage * 1.5)
    if (moveType === 'ほのお') return pokeRound(damage * 0.5)
  }
  return damage
}

export function zeroRolls(): DamageResult['rolls'] {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
}

export function calculateRolls(
  input: DamageCalcInput,
  { moveType, typeEff }: Matchup,
  power: number,
  { atk, def }: { atk: number; def: number },
): DamageResult['rolls'] {
  const { move, attackerAbility, defenderAbility, attackerStatus, isCritical = false } = input
  const effectiveCritical =
    isCritical && defenderAbility !== 'シェルアーマー' && defenderAbility !== 'カブトアーマー'

  // ===== 基本ダメージ =====
  // floor((レベル×2÷5+2)) = floor((50×2÷5+2)) = floor(22) = 22
  const levelCalc = Math.floor(50 * 2 / 5 + 2)  // = 22 (レベル50固定)
  const baseDamage = Math.floor(
    Math.floor(levelCalc * power * atk / def) / 50
  ) + 2

  // ===== 乱数前の補正 =====
  let damage = baseDamage

  // 1. 天候補正（メガソーラーは持ち主自身の技にだけ晴れを適用）
  damage = applyWeatherModifier(damage, moveType, resolveEffectiveWeather({
    weather: input.field.weather,
    attackerAbility: input.attackerAbility,
  }), defenderAbility)

  // 2. 急所補正（1.5倍・切り捨て）
  if (effectiveCritical) {
    damage = pokeRound(damage * 1.5)
  }

  // 最終補正（onModifyDamage）の連結値もロールに依存しないため 1 回だけ解決
  const finalChain = chainModifiers(collectFinalMods(input, moveType, typeEff, effectiveCritical))

  // タイプ一致補正 (STAB)
  // へんげんじざい: 技タイプ=自分のタイプになるため常にSTAB
  // ただし attackerProteanStab=false のときはSTABを乗せない（可変STAB）
  const proteanActive = isProteanLike(attackerAbility) && input.attackerAbilityActivated
  const hasSTAB = proteanActive
    ? (input.attackerProteanStab ?? true)
    : input.attackerTypes.includes(moveType)

  // やけど補正（物理技0.5倍）
  // からげんきはやけどでも威力上昇（2倍）して減衰なし
  const isFacade = move.special === 'facade'
  const gutsActive = attackerAbility === 'こんじょう' && attackerStatus !== null
  const applyBurn = attackerStatus === 'やけど' && move.category === '物理' && !isFacade && !gutsActive

  // 3. 85〜100の16段階乱数を適用し、4〜9の補正をロールごとに計算
  const rolls = zeroRolls()
  for (let i = 0; i < rolls.length; i++) {
    let d = Math.floor(damage * (85 + i) / 100)

    // 4. タイプ一致補正 (STAB)
    if (hasSTAB) {
      if (attackerAbility === 'てきおうりょく') {
        d = pokeRound(d * 2.0)
      } else {
        d = pokeRound(d * 1.5)
      }
    }

    // 5. タイプ相性（へんげんじざい発動時は変換後タイプで判定）
    //    抜群は正確に ×2、いまひとつは 1 段ごとに切り捨て（Showdown modifyDamage 準拠）
    d = applyTypeEffectiveness(d, typeEff)

    // 6. やけど補正
    if (applyBurn) {
      d = pokeRound(d * 0.5)
    }

    // 7. 最終補正（壁・いろめがね・マルチスケイル・いのちのたま・半減実 等を連結して 1 回だけ）
    if (finalChain !== 4096) {
      d = applyModifier4096(d, finalChain)
    }

    // 8. きょけんとつげき後の被ダメ2倍（すべての補正の最後に適用）
    if (input.defenderGlaiveRushVulnerable) {
      d = pokeRound(d * 2)
    }

    // 9. かんつうドリル / ふかしのこぶし: まもるを貫通した接触技は ×0.25
    //    （Showdown champions mod: 最終補正 ModifyDamage の後に battle.modify(baseDamage, 0.25)）
    if (isProtectPiercingActive(attackerAbility, input.attackerAbilityActivated, move)) {
      d = applyModifier4096(d, 1024)
    }

    rolls[i] = Math.max(1, d)  // 最低1ダメージ（無効タイプは0）
  }
  return rolls
}
