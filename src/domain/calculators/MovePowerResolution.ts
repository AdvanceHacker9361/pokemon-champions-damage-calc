import type { SpecialMoveTag } from '@/domain/models/Move'
import type { Weather } from '@/domain/models/Pokemon'
import { resolveSpecialMove, type PowerConditions } from '@/domain/calculators/SpecialMoveCalc'
import { isTerrainPulseActive, resolveEffectiveWeather } from '@/domain/calculators/MoveResolution'

/**
 * 基本威力の解決に必要な技の最小情報。
 * ドメインの `MoveData` と JSON スキーマの `MoveRecord` の両方をそのまま渡せる形にしている。
 */
export interface BasePowerMove {
  power?: number | null
  special?: SpecialMoveTag | null
}

export interface BasePowerContext extends PowerConditions {
  move: BasePowerMove
  weather: Weather
  /** 使用者が接地しているか（省略時は接地扱い） */
  attackerGrounded?: boolean
}

/**
 * 技の「基本威力」を解決する唯一の実装。
 *
 * ダメージ計算エンジン（DamageCalculator）と UI 表示（技スロット / 結果行）の両方から呼び出し、
 * けたぐり・ヘビーボンバー・ジャイロボール・アシストパワー・からげんき・ウェザーボール等の
 * 実行時に決まる威力を 1 か所で決定する。
 *
 * じゅうでん（×2）・メトロノーム・Gのちから（じゅうりょく×1.5）といった
 * 基本威力の「後」に掛かる倍率はここには含まれない。
 */
export function resolveBasePower(ctx: BasePowerContext): number {
  const { move } = ctx

  if (move.special) {
    const result = resolveSpecialMove({
      ...ctx,
      tag: move.special,
      originalPower: move.power ?? 0,
    })
    if (result.effectivePower !== undefined) return result.effectivePower
  }

  // ウェザーボール: 天候時に威力2倍
  if (move.special === 'weather-ball' && resolveEffectiveWeather({
    weather: ctx.weather,
    attackerAbility: ctx.attackerAbility,
  }) !== null) {
    return 100
  }

  // だいちのはどう: フィールド中（使用者が接地）は威力2倍
  if (isTerrainPulseActive({
    moveSpecial: move.special,
    terrain: ctx.terrain,
    attackerGrounded: ctx.attackerGrounded,
  })) {
    return (move.power ?? 50) * 2
  }

  return move.power ?? 0
}
