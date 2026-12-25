import type { SpecialMoveTag } from '@/domain/models/Move'
import { isMoldBreaker } from '@/domain/calculators/damage/abilities'
import type { TerrainField, TypeName, Weather } from '@/domain/models/Pokemon'

interface MoveResolutionInput {
  moveType: TypeName
  moveSpecial?: SpecialMoveTag | null
  weather: Weather
  /** だいちのはどう等、フィールドでタイプが変わる技の判定に使う */
  terrain?: TerrainField
  /** 使用者が接地しているか（省略時は接地扱い） */
  attackerGrounded?: boolean
  attackerAbility?: string
}

/**
 * スキン特性: ノーマル技 → 変換後のタイプ（威力 ×1.2 は DamageCalculator 側で適用）。
 * タイプ解決（MoveResolution）と威力補正（DamageCalculator）の両方がこの表を参照する。
 */
export const SKIN_ABILITY_TYPES: Readonly<Record<string, TypeName>> = {
  'フェアリースキン': 'フェアリー',
  'スカイスキン': 'ひこう',
  'エレキスキン': 'でんき',
  'フリーズスキン': 'こおり',
  'ドラゴンスキン': 'ドラゴン',
}

/** スキン特性（ノーマル技を変換する特性）なら変換後タイプ、それ以外は null */
export function resolveSkinType(ability: string | null | undefined): TypeName | null {
  if (ability == null) return null
  return SKIN_ABILITY_TYPES[ability] ?? null
}

/** ふゆう系（じめん技を無効化する＝接地していない）特性 */
const LEVITATE_LIKE_ABILITIES = new Set(['ふゆう', 'うなぎのぼり'])

/**
 * ふゆう系（接地しない）特性かを判定する。
 * 防御側のじめん技無効化判定（DamageCalculator）と
 * 攻撃側の接地判定（だいちのはどう）で同じリストを共有する。
 */
export function isLevitateLikeAbility(ability: string | null | undefined): boolean {
  return ability != null && LEVITATE_LIKE_ABILITIES.has(ability)
}

/**
 * 使用者が接地しているかを解決する。
 * ひこうタイプ / ふゆう系特性 / ふうせん所持 で浮いているが、
 * じゅうりょく中は全員が接地扱いになる。
 */
export function resolveAttackerGrounded({
  types,
  ability,
  item,
  isGravity,
}: {
  types?: TypeName[]
  ability?: string | null
  item?: string | null
  isGravity?: boolean
}): boolean {
  if (isGravity === true) return true
  // くろいてっきゅう: ひこう / ふゆう系でも接地扱い（防御側の接地判定と対称）
  if (item === 'くろいてっきゅう') return true
  if (types?.includes('ひこう')) return false
  if (isLevitateLikeAbility(ability)) return false
  if (item === 'ふうせん') return false
  return true
}

/**
 * 技を受ける側が接地しているか（フィールドによる威力変化の判定用）。
 * うちおとす等の接地状態・じゅうりょく・くろいてっきゅうで接地し、
 * かたやぶり系の技の間は防御側の ふゆう系特性 を無視して接地扱いにする。
 */
export function resolveDefenderGroundedForTerrain({
  types,
  ability,
  item,
  grounded,
  isGravity,
  attackerAbility,
}: {
  types?: TypeName[]
  ability?: string | null
  item?: string | null
  /** うちおとす等による接地状態 */
  grounded?: boolean
  isGravity?: boolean
  attackerAbility?: string | null
}): boolean {
  if (grounded === true || isGravity === true || item === 'くろいてっきゅう') return true
  return resolveAttackerGrounded({
    types,
    ability: isMoldBreaker(attackerAbility) ? '' : ability,
    item,
    isGravity,
  })
}

/** だいちのはどう: フィールド → 変化後のタイプ（フィールドなしは null） */
export function resolveTerrainPulseType(terrain: TerrainField): TypeName | null {
  switch (terrain) {
    case 'エレキ': return 'でんき'
    case 'グラス': return 'くさ'
    case 'サイコ': return 'エスパー'
    case 'ミスト': return 'フェアリー'
    default: return null
  }
}

/**
 * だいちのはどうの効果（タイプ変化 + 威力2倍）が発動しているか。
 * フィールドが張られていて、かつ使用者が接地しているときのみ発動する。
 */
export function isTerrainPulseActive({
  moveSpecial,
  terrain,
  attackerGrounded,
}: Pick<MoveResolutionInput, 'moveSpecial' | 'terrain' | 'attackerGrounded'>): boolean {
  if (moveSpecial !== 'terrain-pulse') return false
  if (resolveTerrainPulseType(terrain ?? null) === null) return false
  return attackerGrounded ?? true
}

/**
 * 技の使用者から見た実効天候（天候補正・ウェザーボール等「技」が参照する天候）。
 *
 * メガソーラー: 持ち主が技を使っている間だけ、その技は晴れとして扱われる。
 * Showdown `Pokemon#effectiveWeather` は `battle.activePokemon?.hasAbility('megasol')`
 * （＝行動中のポケモン）で判定するため、防御側のメガソーラーは攻撃側の技に影響しない。
 * 特性（サンパワー・こだいかっせい・すなのちから等）の天候判定には使わず、
 * 実際の場の天候（`field.weather`）を使うこと。
 */
export function resolveEffectiveWeather({
  weather,
  attackerAbility,
}: Pick<MoveResolutionInput, 'weather' | 'attackerAbility'>): Weather {
  if (attackerAbility === 'メガソーラー') {
    return 'はれ'
  }
  return weather
}

export function resolveWeatherAwareMoveType(input: MoveResolutionInput): TypeName {
  if (input.moveSpecial === 'weather-ball') {
    switch (resolveEffectiveWeather(input)) {
      case 'はれ': return 'ほのお'
      case 'あめ': return 'みず'
      case 'すなあらし': return 'いわ'
      case 'ゆき': return 'こおり'
      default: return 'ノーマル'
    }
  }

  // だいちのはどう: フィールドのタイプが スキン特性 より優先される
  if (isTerrainPulseActive(input)) {
    const terrainType = resolveTerrainPulseType(input.terrain ?? null)
    if (terrainType !== null) return terrainType
  }

  if (input.moveType === 'ノーマル') {
    const skinType = resolveSkinType(input.attackerAbility)
    if (skinType !== null) return skinType
  }
  return input.moveType
}

export function resolveWeatherAwareMovePower({
  movePower,
  moveSpecial,
  weather,
  terrain,
  attackerGrounded,
  attackerAbility,
}: {
  movePower: number | null | undefined
  moveSpecial?: SpecialMoveTag | null
  weather: Weather
  terrain?: TerrainField
  attackerGrounded?: boolean
  attackerAbility?: string
}): number | null {
  if (moveSpecial === 'weather-ball' &&
      resolveEffectiveWeather({ weather, attackerAbility }) !== null) {
    return 100
  }
  if (isTerrainPulseActive({ moveSpecial, terrain, attackerGrounded })) {
    return (movePower ?? 50) * 2
  }
  return movePower ?? null
}
