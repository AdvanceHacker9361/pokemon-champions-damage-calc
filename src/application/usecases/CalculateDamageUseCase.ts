import { ItemRepository } from '@/data/repositories/ItemRepository'
import type { RuleContext } from '@/domain/calculators/FixedDamage'
import { calculateDamage, isMoldBreaker } from '@/domain/calculators/DamageCalculator'
import { resolveShellSideArm } from '@/domain/calculators/ShellSideArm'
import { calculateStats } from '@/application/usecases/CalculateStatsUseCase'
import type { StatNatures } from '@/application/usecases/CalculateStatsUseCase'
import type { DamageResult } from '@/domain/models/DamageResult'
import type { MoveData } from '@/domain/models/Move'
import type { BattleField } from '@/domain/models/BattleField'
import type { StatusCondition, StatKey, TypeName } from '@/domain/models/Pokemon'
import type { SpDistribution } from '@/domain/models/StatPoints'
import type { BaseStats } from '@/domain/models/Pokemon'

export interface PokemonBattleState {
  baseStats: BaseStats
  types: TypeName[]
  sp: SpDistribution
  statNatures?: StatNatures
  abilityName: string
  itemName: string | null
  /** でんきだま等、種族限定の持ち物効果判定に使う日本語種族名 */
  speciesName?: string
  ranks: Partial<Record<StatKey, number>>
  status: StatusCondition
  abilityActivated?: boolean
  supremeOverlordBoost?: number
  proteanType?: TypeName | null
  proteanStab?: boolean
  weight?: number
  /** じゅうでん状態: 次の電気技の威力2倍 */
  chargeActive?: boolean
  /**
   * もらいびの「ほのお威力アップ状態」（メガシンカ後の引き継ぎ）。
   * 特性がもらいびでなくても ほのお技 ×1.5（もらいび＋abilityActivated と重複しない）
   */
  flashFireBoosted?: boolean
  /** メトロノーム: 同じ技の連続使用による威力倍率 */
  metronomeMultiplier?: number
  /** うちおとす等による接地状態: じめん技が ひこう/ふゆう にも当たる */
  grounded?: boolean
  /** きょけんとつげき使用後: 次に自分が動くまで、受けるダメージ2倍・相手の攻撃は必中 */
  glaiveRushVulnerable?: boolean
}

export interface CalculateDamageInput extends RuleContext {
  attacker: PokemonBattleState
  defender: PokemonBattleState
  move: MoveData
  field: BattleField
  isCritical?: boolean
  skipHalfBerry?: boolean
}

/**
 * 技の使用時に決まる分類変化を解決する（シェルアームズの物理化）。
 * 判定は 1 回の技使用につき 1 度、ランク補正込み・特性/持ち物補正なしの実数値で行う
 * （急所によるランク無視の前の値。Showdown `getStat(stat, false, true)`）。
 * 下流（やけど・壁・かたいツメ・接触判定・くだけるよろい等）はすべて解決後の分類/接触を参照する。
 */
export function prepareMoveForCalculation(
  move: MoveData,
  attacker: Pick<PokemonBattleState, 'baseStats' | 'sp' | 'statNatures' | 'ranks'>,
  defender: Pick<PokemonBattleState, 'baseStats' | 'sp' | 'statNatures' | 'ranks'>,
): MoveData {
  if (move.special !== 'shell-side-arm') return move
  const attackerStats = calculateStats({
    baseStats: attacker.baseStats, sp: attacker.sp, statNatures: attacker.statNatures, ranks: attacker.ranks,
  })
  const defenderStats = calculateStats({
    baseStats: defender.baseStats, sp: defender.sp, statNatures: defender.statNatures, ranks: defender.ranks,
  })
  return resolveShellSideArm(move, attackerStats, defenderStats)
}

const CRITICAL_BLOCKER_ABILITIES = new Set(['シェルアーマー', 'カブトアーマー'])

export function executeDamageCalculation(
  rawInput: CalculateDamageInput,
): DamageResult {
  // シェルアームズ等、技使用時の分類変化を解決（解決済みの技はそのまま）
  const input: CalculateDamageInput = {
    ...rawInput,
    move: prepareMoveForCalculation(rawInput.move, rawInput.attacker, rawInput.defender),
  }
  const attackerHasMoldBreaker = isMoldBreaker(input.attacker.abilityName)
  const effectiveCritical =
    input.isCritical === true && !CRITICAL_BLOCKER_ABILITIES.has(input.defender.abilityName)

  // てんねん: 相手の攻撃/防御ランク補正を無効化して実数値を再計算
  // ただし攻撃側がかたやぶり系の場合はてんねんを無視してランク補正をそのまま採用
  const baseAttackerRanks =
    input.defender.abilityName === 'てんねん' && !attackerHasMoldBreaker
      ? { ...input.attacker.ranks, atk: 0, spa: 0 }
      : input.attacker.ranks

  // 急所時: 自分の攻撃/特攻ランク低下を無視する（Gen 9 仕様）
  const attackerRanks =
    effectiveCritical
      ? {
          ...baseAttackerRanks,
          atk: Math.max(0, baseAttackerRanks.atk ?? 0),
          spa: Math.max(0, baseAttackerRanks.spa ?? 0),
        }
      : baseAttackerRanks

  // せいなるつるぎ・ＤＤラリアット: 相手の防御/特防ランク補正を（上昇・低下とも）無視する。
  // 攻撃側てんねんと同じ扱いで、くだけるよろい／じきゅうりょくの多段中のランク変動も無効になる
  const baseDefenderRanks =
    input.attacker.abilityName === 'てんねん' || input.move.ignoreDefenseStages === true
      ? { ...input.defender.ranks, def: 0, spd: 0 }
      : input.defender.ranks

  const defenderRanks =
    effectiveCritical
      ? {
          ...baseDefenderRanks,
          def: Math.min(0, baseDefenderRanks.def ?? 0),
          spd: Math.min(0, baseDefenderRanks.spd ?? 0),
        }
      : baseDefenderRanks

  const attackerStats = calculateStats({
    baseStats: input.attacker.baseStats,
    sp: input.attacker.sp,
    statNatures: input.attacker.statNatures,
    ranks: attackerRanks,
  })

  const defenderStats = calculateStats({
    baseStats: input.defender.baseStats,
    sp: input.defender.sp,
    statNatures: input.defender.statNatures,
    ranks: defenderRanks,
  })

  // こだいかっせい/クォークチャージの最大ステータス判定はランク補正前の実数値で行う
  const attackerRawStats = calculateStats({
    baseStats: input.attacker.baseStats,
    sp: input.attacker.sp,
    statNatures: input.attacker.statNatures,
    ranks: {},
  })
  const defenderRawStats = calculateStats({
    baseStats: input.defender.baseStats,
    sp: input.defender.sp,
    statNatures: input.defender.statNatures,
    ranks: {},
  })

  return calculateDamage({
    attackerStats,
    attackerRawStats,
    attackerTypes: input.attacker.types,
    attackerAbility: input.attacker.abilityName,
    attackerItem: input.attacker.itemName,
    attackerName: input.attacker.speciesName,
    attackerStatus: input.attacker.status,
    attackerAbilityActivated: input.attacker.abilityActivated,
    attackerSupremeOverlordBoost: input.attacker.supremeOverlordBoost,
    attackerProteanStab: input.attacker.proteanStab,
    attackerRankModifiers: input.attacker.ranks,
    attackerWeight: input.attacker.weight,
    attackerChargeActive: input.attacker.chargeActive,
    attackerFlashFireBoosted: input.attacker.flashFireBoosted,
    attackerMetronomeMultiplier: input.attacker.metronomeMultiplier,
    defenderStats,
    defenderRawStats,
    defenderTypes: input.defender.types,
    defenderAbility: input.defender.abilityName,
    defenderItem: input.defender.itemName,
    defenderStatus: input.defender.status,
    defenderAbilityActivated: input.defender.abilityActivated,
    defenderProteanType: input.defender.proteanType,
    defenderWeight: input.defender.weight,
    defenderGrounded: input.defender.grounded,
    defenderGlaiveRushVulnerable: input.defender.glaiveRushVulnerable,
    moveInput: input.moveInput,
    attackerStartHp: input.attackerStartHp,
    defenderStartHp: input.defenderStartHp,
    move: input.move.special === 'fling'
      ? { ...input.move, power: ItemRepository.findByName(input.attacker.itemName ?? '')?.flingPower ?? null }
      : input.move,
    field: input.field,
    isCritical: input.isCritical,
    skipHalfBerry: input.skipHalfBerry,
  })
}
