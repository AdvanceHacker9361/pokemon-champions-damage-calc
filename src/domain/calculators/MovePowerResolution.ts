import type { SpecialMoveTag } from '@/domain/models/Move'
import type { TerrainField, Weather } from '@/domain/models/Pokemon'
import { resolveSpecialMove, type PowerConditions } from '@/domain/calculators/SpecialMoveCalc'
import { isTerrainPulseActive, resolveEffectiveWeather } from '@/domain/calculators/MoveResolution'

/**
 * 基本威力の解決に必要な技の最小情報。
 * ドメインの `MoveData` と JSON スキーマの `MoveRecord` の両方をそのまま渡せる形にしている。
 */
export interface BasePowerMove {
  name?: string
  power?: number | null
  special?: SpecialMoveTag | null
}

export interface BasePowerContext extends PowerConditions {
  move: BasePowerMove
  weather: Weather
  /** 使用者が接地しているか（省略時は接地扱い） */
  attackerGrounded?: boolean
  /** 受ける側が接地しているか（ライジングボルト。省略時は接地扱い） */
  defenderGrounded?: boolean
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
 * ワイドフォース・ミストバースト・ソーラービーム系の倍率も @smogon/calc と同じく
 * 威力段階の補正（onBasePower, 4096 分率）として `damage/power.ts` で掛けるため、ここには含めない。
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

  // ライジングボルト: エレキフィールド中で受ける側が接地していれば威力2倍
  // （@smogon/calc `case 'Rising Voltage'`: basePower = move.bp * 2）。
  // 威力選択（70/140）より場の条件を優先し、選択値に関係なく 70 または 140 に決める。
  if (move.name === 'ライジングボルト') {
    return isRisingVoltageBoosted(ctx) ? 140 : 70
  }

  return move.power ?? 0
}

/** ライジングボルトがエレキフィールドで威力2倍になるか */
export function isRisingVoltageBoosted(ctx: BasePowerContext): boolean {
  const { move } = ctx
  if (move.name !== 'ライジングボルト') return false
  return ctx.terrain === 'エレキ' && (ctx.defenderGrounded ?? true)
}

/**
 * 威力段階（onBasePower）で掛かる、技自身のフィールド・天候依存の倍率。
 * 4096 分率で返し、他の威力補正と連結して 1 回だけ丸める（@smogon/calc `calculateBPModsChampions`）。
 *
 * - ワイドフォース: サイコフィールド中で使用者が接地していれば ×1.5（6144）
 * - ミストバースト: ミストフィールド中で使用者が接地していれば ×1.5（6144）
 * - ソーラービーム / ソーラーブレード: あめ・すなあらし・ゆきで ×0.5（2048）。
 *   使用者がメガソーラーなら半減しない
 *
 * 表示上の威力（@smogon/calc の `desc.moveBP`）は `resolveDisplayBasePower` で求める。
 */
export function terrainWeatherBasePowerMod(ctx: BasePowerContext): number {
  const { move } = ctx
  const attackerGrounded = ctx.attackerGrounded ?? true
  if (move.name === 'ワイドフォース' && ctx.terrain === 'サイコ' && attackerGrounded) return 6144
  if (move.name === 'ミストバースト' && ctx.terrain === 'ミスト' && attackerGrounded) return 6144
  if ((move.name === 'ソーラービーム' || move.name === 'ソーラーブレード') &&
      (ctx.weather === 'あめ' || ctx.weather === 'すなあらし' || ctx.weather === 'ゆき') &&
      ctx.attackerAbility !== 'メガソーラー') {
    return 2048
  }
  return 4096
}

/**
 * UI の威力バッジに出す威力。基本威力に技自身のフィールド・天候倍率を掛けた値
 * （ワイドフォース 80 → 120、ソーラーブレード 125 → 62.5 など）。
 */
export function resolveDisplayBasePower(ctx: BasePowerContext): number {
  const base = resolveBasePower(ctx)
  const mod = terrainWeatherBasePowerMod(ctx)
  return mod === 4096 ? base : base * mod / 4096
}

/** アイアンローラー: フィールドがないと失敗する（@smogon/calc: `move.named('Steel Roller') && !field.terrain`） */
export function isSteelRollerFailed(moveName: string, terrain: TerrainField | undefined): boolean {
  return moveName === 'アイアンローラー' && !terrain
}
