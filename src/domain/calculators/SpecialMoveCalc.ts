import type { SpecialMoveTag } from '@/domain/models/Move'
import type { ComputedStats, MoveCategory, StatusCondition, TerrainField, Weather } from '@/domain/models/Pokemon'
import { isMoldBreaker } from './damage/abilities'
import { chainModifiers, pokeRound } from './damage/modifiers'
import { isParadoxAbilityActive, resolveParadoxBoostStat } from './damage/paradox'

/**
 * きしかいせい / じたばた の HP別威力を返す
 * ratio = floor(48 * currentHP / maxHP) で6段階に分類
 */
export function resolveReversalPower(currentHP: number, maxHP: number): number {
  if (maxHP <= 0) return 20
  const ratio = Math.floor(48 * Math.max(1, currentHP) / maxHP)
  if (ratio < 2)  return 200  // HP ≈ 4% 以下
  if (ratio < 5)  return 150  // HP ≈ 9% 以下
  if (ratio < 10) return 100  // HP ≈ 19% 以下 (p=5..9)
  if (ratio < 17) return 80   // HP ≈ 34% 以下 (p=10..16)
  if (ratio < 33) return 40   // HP ≈ 68% 以下
  return 20                    // それ以上
}

/** 体重別威力テーブル (くさむすび・けたぐり) */
const WEIGHT_POWER_TABLE: { maxWeight: number; power: number }[] = [
  { maxWeight: 10,   power: 20 },
  { maxWeight: 25,   power: 40 },
  { maxWeight: 50,   power: 60 },
  { maxWeight: 100,  power: 80 },
  { maxWeight: 200,  power: 100 },
  { maxWeight: Infinity, power: 120 },
]

export function getWeightPower(weight: number): number {
  return WEIGHT_POWER_TABLE.find(t => weight < t.maxWeight)?.power ?? 120
}

/** 技の使用者を attacker とする。Stats はランク補正後、RawStats は補正前の実数値。 */
export interface PowerConditions {
  attackerStats: ComputedStats
  defenderStats: ComputedStats
  isAttackerTailwind?: boolean
  isDefenderTailwind?: boolean
  attackerWeight?: number
  defenderWeight?: number
  attackerStatus?: StatusCondition
  defenderStatus?: StatusCondition
  attackerAbility?: string
  defenderAbility?: string
  attackerItem?: string | null
  defenderItem?: string | null
  attackerAbilityActivated?: boolean
  defenderAbilityActivated?: boolean
  attackerRawStats?: ComputedStats
  defenderRawStats?: ComputedStats
  weather?: Weather
  terrain?: TerrainField
  attackerRankModifiers?: Record<string, number>
}

export interface SpecialMoveContext extends PowerConditions {
  tag: SpecialMoveTag
  originalPower?: number
}

/** ランク補正後に特性・持ち物をまとめて丸め、最後にまひを適用する。 */
export function effectiveSpeed(ctx: PowerConditions, side: 'attacker' | 'defender'): number {
  const stats = ctx[`${side}Stats`]
  const ability = ctx[`${side}Ability`] ?? ''
  const item = ctx[`${side}Item`] ?? null
  const status = ctx[`${side}Status`]
  const { weather = null, terrain = null } = ctx
  const mods: number[] = []
  if ((ability === 'すいすい' && weather === 'あめ') ||
      (ability === 'ようりょくそ' && weather === 'はれ') ||
      (ability === 'すなかき' && weather === 'すなあらし') ||
      (ability === 'ゆきかき' && weather === 'ゆき') ||
      (ability === 'サーフテール' && terrain === 'エレキ')) {
    mods.push(8192)
  } else if (ability === 'はやあし' && status) {
    mods.push(6144)
  } else if (isParadoxAbilityActive(ability, ctx[`${side}AbilityActivated`], item, weather, terrain) &&
             resolveParadoxBoostStat(ctx[`${side}RawStats`] ?? stats) === 'spe') {
    mods.push(6144)
  }
  if (side === 'attacker' ? ctx.attackerAbilityActivated : ctx.defenderAbilityActivated) {
    if (ability === 'かるわざ') mods.push(8192)
    if (ability === 'スロースタート') mods.push(2048)
  }
  if (side === 'attacker' ? ctx.isAttackerTailwind : ctx.isDefenderTailwind) mods.push(8192)
  if (item === 'こだわりスカーフ') mods.push(6144)
  if (item === 'くろいてっきゅう') mods.push(2048)

  const modifier = Math.max(410, Math.min(131172, chainModifiers(mods)))
  const speed = pokeRound(stats.spe * modifier / 4096)
  const final = status === 'まひ' && ability !== 'はやあし' ? Math.floor(speed / 2) : speed
  return Math.max(0, Math.min(10000, final))
}

/** 体重特性の補正は hg 単位で切り捨てる。かたやぶり系は相手の特性だけ無視する。 */
export function effectiveWeight(ctx: PowerConditions, side: 'attacker' | 'defender'): number {
  const weight = ctx[`${side}Weight`] ?? (side === 'attacker' ? 0 : 1)
  if (side === 'defender' && isMoldBreaker(ctx.attackerAbility)) return weight
  const ability = ctx[`${side}Ability`]
  const factor = ability === 'ヘヴィメタル' ? 2 : ability === 'ライトメタル' ? 0.5 : 1
  return factor === 1 ? weight : Math.max(1, Math.trunc(weight * 10 * factor)) / 10
}

export interface SpecialMoveResult {
  /** 実際に使用する攻撃実数値 */
  effectiveAtk: number
  /** 攻撃実数値として参照するステータス（わざわい系・こだいかっせい等のステータス別補正用） */
  effectiveAtkStat: 'atk' | 'def' | 'spa' | 'spd'
  /** 攻撃実数値の持ち主（イカサマは防御側のこうげきを使う） */
  effectiveAtkOwner: 'attacker' | 'defender'
  /** 実際に使用する防御実数値 */
  effectiveDef: number
  /** 防御側のB/Dどちらを参照するか */
  effectiveDefStat: 'def' | 'spd'
  /** 適用する技の威力 */
  effectivePower: number
  /** 物理/特殊の判定（特殊だが防御参照の技等に使用） */
  effectiveCategory: MoveCategory
}

export function resolveSpecialMove(ctx: SpecialMoveContext): Partial<SpecialMoveResult> {
  const { tag, attackerStats, defenderStats, attackerStatus,
          attackerRankModifiers } = ctx

  switch (tag) {
    case 'foul-play':
      // イカサマ: 相手のこうげきで計算
      return { effectiveAtk: defenderStats.atk, effectiveAtkStat: 'atk', effectiveAtkOwner: 'defender' }

    case 'body-press':
      // ボディプレス: 自分のぼうぎょで攻撃
      return { effectiveAtk: attackerStats.def, effectiveAtkStat: 'def', effectiveAtkOwner: 'attacker', effectiveCategory: '物理' }

    case 'photon-geyser':
      // フォトンゲイザー: 攻撃 > 特攻なら物理扱い
      if (attackerStats.atk > attackerStats.spa) {
        return { effectiveAtk: attackerStats.atk, effectiveAtkStat: 'atk', effectiveAtkOwner: 'attacker', effectiveCategory: '物理' }
      }
      return { effectiveAtk: attackerStats.spa, effectiveAtkStat: 'spa', effectiveAtkOwner: 'attacker', effectiveCategory: '特殊' }

    case 'psyshock':
      // サイコショック・サイコブレイク: 特殊技だが相手のぼうぎょで計算
      return { effectiveDef: defenderStats.def, effectiveDefStat: 'def', effectiveCategory: '特殊' }

    case 'electro-ball': {
      const target = effectiveSpeed(ctx, 'defender')
      const ratio = target === 0 ? 0 : Math.floor(effectiveSpeed(ctx, 'attacker') / target)
      return { effectivePower: ratio >= 4 ? 150 : ratio >= 3 ? 120 : ratio >= 2 ? 80 : ratio >= 1 ? 60 : 40 }
    }

    case 'gyro-ball': {
      const speed = effectiveSpeed(ctx, 'attacker')
      const power = speed === 0 ? 1 : Math.floor(25 * effectiveSpeed(ctx, 'defender') / speed) + 1
      return { effectivePower: Math.min(150, power) }
    }

    case 'grass-knot':
    case 'low-kick':
      // 体重依存威力
      return { effectivePower: getWeightPower(effectiveWeight(ctx, 'defender')) }

    case 'facade':
      // からげんき: やけど/まひ/どく時威力140
      if (attackerStatus === 'やけど' || attackerStatus === 'まひ' ||
          attackerStatus === 'どく' || attackerStatus === 'もうどく') {
        return { effectivePower: 140 }
      }
      return {}

    case 'heavy-slam': {
      const atkW = effectiveWeight(ctx, 'attacker')
      const defW = effectiveWeight(ctx, 'defender')
      const ratio = defW > 0 ? atkW / defW : 0
      if (ratio >= 5) return { effectivePower: 120 }
      if (ratio >= 4) return { effectivePower: 100 }
      if (ratio >= 3) return { effectivePower: 80 }
      if (ratio >= 2) return { effectivePower: 60 }
      return { effectivePower: 40 }
    }

    case 'stored-power': {
      // アシストパワー・つけあがる: 20 + 20 × Σ(自分の正のランク補正)
      const positiveSum = Object.values(attackerRankModifiers ?? {})
        .reduce((sum, v) => sum + Math.max(0, v), 0)
      return { effectivePower: 20 + 20 * positiveSum }
    }

    case 'stealth-rock':
      // ステルスロックはダメージ計算とは別扱い（DamageCalculatorで処理）
      return {}

    default:
      return {}
  }
}
