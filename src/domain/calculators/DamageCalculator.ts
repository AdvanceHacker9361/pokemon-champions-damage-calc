import { calculateRule, moveRule } from './FixedDamage'
import type { DamageResult } from '@/domain/models/DamageResult'
import { calcKoProbability } from '@/domain/calculators/KoProbabilityCalc'
import { calcRollPercent } from '@/domain/models/DamageResult'
import type { DamageCalcInput } from './damage/input'
import { resolveStats } from './damage/stats'
import { resolveInputBasePower, resolveInputDisplayBasePower, resolvePower } from './damage/power'
import { isSteelRollerFailed } from './MovePowerResolution'
import { resolveMatchup } from './damage/matchup'
import { zeroRolls, calculateRolls } from './damage/rolls'

export type { DamageCalcInput } from './damage/input'
export { isMoldBreaker, isFlashFireBoostActive, isProteanLike, isProtectPiercingActive } from './damage/abilities'
export { chainModifiers } from './damage/modifiers'
export type { BoostableStat } from './damage/stats'
export { resolveParadoxBoostStat } from './damage/stats'
export { resolveInputBasePower, resolveInputDisplayBasePower } from './damage/power'
export { resolveMoveTypeEffectiveness } from './damage/matchup'
export { wouldHalfBerryActivate } from './damage/finalModifiers'

/**
 * ダメージ計算メイン関数
 * Gen9 ダメージ計算式 + Champions 仕様（16段階乱数・どくぼうそう ×2・まもる貫通 ×0.25 等）
 *
 * 補正は Showdown / @smogon/calc と同じ段階に分けて、段階ごとに 4096 分率で連結し 1 回だけ丸める:
 *   1. 威力段階（onBasePower）: resolvePower
 *   2. 攻撃段階（onModifyAtk/SpA）: resolveAtk
 *   3. 防御段階（onModifyDef/SpD）: resolveDef
 *   4. 基本ダメージ → 天候 → 急所 → 乱数 → タイプ一致 → タイプ相性 → やけど
 *   5. 最終補正（onModifyDamage）: collectFinalMods
 *   6. Champions / 本ツール固有の後置補正: きょけんとつげき ×2 → まもる貫通 ×0.25 → 最低 1
 * Champions仕様: 16段階乱数ロール（85〜100）すべてを返す
 */
export function calculateDamage(input: DamageCalcInput): DamageResult {
  const { defenderStats } = input
  const matchup = resolveMatchup(input)
  const rule = moveRule(input.move, input.attackerTypes.includes('こおり'))
  if (rule) return calculateRule(input, rule, matchup.immune)
  const basePower = resolveInputBasePower(input, matchup)
  const displayBasePower = resolveInputDisplayBasePower(input, matchup)
  const power = resolvePower(input, basePower, matchup)
  // アイアンローラー: フィールドがないと失敗（タイプ無効が優先）
  if (isSteelRollerFailed(input.move.name, input.field.terrain)) {
    return {
      outcome: matchup.immune
        ? { kind: 'noEffect' as const }
        : { kind: 'failed' as const, reason: 'フィールドがない' },
      rolls: zeroRolls(), min: 0, max: 0,
      defenderMaxHp: defenderStats.hp,
      percentMin: 0, percentMax: 0,
      koResult: { type: 'no-ko' },
      basePower: displayBasePower,
    }
  }
  if (power === 0) {
    return {
      ...(input.move.special === 'fling' && {
        outcome: matchup.immune ? { kind: 'noEffect' as const } : {
          kind: 'failed' as const, reason: !input.attackerItem || input.attackerItem === 'なし'
            ? '持ち物なし' : input.attackerItem + 'は投げられません',
        },
      }),
      rolls: zeroRolls(), min: 0, max: 0,
      defenderMaxHp: defenderStats.hp,
      percentMin: 0, percentMax: 0,
      koResult: { type: 'no-ko' },
      basePower: displayBasePower,
    }
  }

  const effectiveRolls = matchup.immune
    ? zeroRolls()
    : calculateRolls(input, matchup, power, resolveStats(input, matchup.moveType))

  const min = effectiveRolls[0]
  const max = effectiveRolls[15]
  const defHp = defenderStats.hp

  return {
    rolls: effectiveRolls,
    min,
    max,
    defenderMaxHp: defHp,
    percentMin: calcRollPercent(min, defHp),
    percentMax: calcRollPercent(max, defHp),
    koResult: calcKoProbability(Array.from(effectiveRolls), defHp),
    basePower: displayBasePower,
  }
}
