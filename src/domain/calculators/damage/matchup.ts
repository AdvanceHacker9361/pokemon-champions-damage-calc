import type { TypeName } from '@/domain/models/Pokemon'
import type { MoveData } from '@/domain/models/Move'
import { getTypeEffectiveness } from '@/domain/constants/typeChart'
import { isLevitateLikeAbility, isTerrainPulseActive, resolveAttackerGrounded, resolveDefenderGroundedForTerrain, resolveWeatherAwareMoveType } from '@/domain/calculators/MoveResolution'
import type { DamageCalcInput } from './input'
import { isMoldBreaker, isProteanLike } from './abilities'

/** 特定タイプの技を無効化する特性 → 無効化するタイプ（かたやぶり系で貫通） */
const TYPE_IMMUNITY_ABILITIES: Record<string, TypeName> = {
  'ちょすい': 'みず', 'よびみず': 'みず', 'かんそうはだ': 'みず',
  'ちくでん': 'でんき', 'ひらいしん': 'でんき', 'でんきエンジン': 'でんき',
  'もらいび': 'ほのお',
  'そうしょく': 'くさ',
  'どしょく': 'じめん',
}

/** 技フラグ単位で無効化する特性（かたやぶり系で貫通） */
function isFlagImmuneAbility(defenderAbility: string, move: MoveData): boolean {
  if (defenderAbility === 'ぼうおん') return move.flags.sound
  if (defenderAbility === 'ぼうだん') return move.flags.bullet
  return false
}

/**
 * 技の（実効）タイプ相性倍率を解決する。
 * - フリーズドライ: みずタイプへは常に 2倍（他タイプは こおり として判定）
 * - フライングプレス: かくとう と ひこう の相性の積（Showdown `flyingpress.onEffectiveness`）。
 *   技タイプ自体は かくとう のままなので、タイプ一致・特性・持ち物は かくとう として扱う。
 *   ゴーストへは かくとう 側で無効（きもったまは呼び出し側でゴーストを除外済み）。
 *
 * 半減実・フィルター・たつじんのおび等の「効果抜群」判定もこの値を使う。
 */
export function resolveMoveTypeEffectiveness(
  moveType: TypeName,
  moveSpecial: MoveData['special'] | undefined,
  defenderTypes: TypeName[],
): number {
  if (moveSpecial === 'freeze-dry' && defenderTypes.includes('みず')) {
    let eff = 1
    for (const defType of defenderTypes) {
      eff *= defType === 'みず' ? 2 : getTypeEffectiveness('こおり', [defType])
    }
    return eff
  }
  const base: number = getTypeEffectiveness(moveType, defenderTypes)
  if (moveSpecial === 'flying-press' && moveType === 'かくとう') {
    return base * getTypeEffectiveness('ひこう', defenderTypes)
  }
  return base
}

/**
 * 攻撃側（技の使用者）が接地しているか。
 * だいちのはどうのフィールド判定に使う（じゅうりょく中は全員接地）。
 */
export function resolveInputAttackerGrounded(input: DamageCalcInput): boolean {
  return resolveAttackerGrounded({
    types: input.attackerTypes,
    ability: input.attackerAbility,
    item: input.attackerItem,
    isGravity: input.field.isGravity,
  })
}

/** 技のタイプを解決（スキン特性・フィールド（だいちのはどう）によるタイプ変換を含む） */
function resolveMoveType(input: DamageCalcInput): TypeName {
  return resolveWeatherAwareMoveType({
    moveType: input.move.type,
    moveSpecial: input.move.special,
    weather: input.field.weather,
    terrain: input.field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
    attackerAbility: input.attackerAbility,
  })
}

/** 威力段階の補正を決めるために calculateDamage で先に解決しておく値 */
export interface PowerContext {
  /** スキン・ウェザーボール・だいちのはどう適用後の技タイプ */
  moveType: TypeName
  /** だいちのはどうがフィールドでタイプ変化中（スキン特性の×1.2を抑止する） */
  terrainPulseActive: boolean
  /** 技の使用者が接地しているか（フィールドの威力強化の条件） */
  attackerGrounded: boolean
  /** 技を受ける側が接地しているか（フィールドの威力軽減の条件） */
  defenderGrounded: boolean
}

export interface Matchup extends PowerContext {
  typeEff: number
  immune: boolean
}

export function resolveMatchup(input: DamageCalcInput): Matchup {
  const { move, attackerAbility, defenderAbility, field } = input
  const moveType = resolveMoveType(input)
  const attackerGrounded = resolveInputAttackerGrounded(input)
  // だいちのはどうがフィールドでタイプ変化している間、スキン特性は何もしない（×1.2も乗らない）
  const terrainPulseActive = isTerrainPulseActive({
    moveSpecial: move.special,
    terrain: field.terrain,
    attackerGrounded,
  })

  // へんげんじざい / リベロ: 防御側タイプを変換済みタイプで上書き
  const baseDefenderTypes: TypeName[] =
    (isProteanLike(defenderAbility) &&
     input.defenderAbilityActivated &&
     input.defenderProteanType != null)
      ? [input.defenderProteanType]
      : input.defenderTypes

  // きもったま: ノーマル/かくとう技がゴーストタイプに対しても等倍以上で当たる
  const scrappyActive = attackerAbility === 'きもったま' &&
    (moveType === 'ノーマル' || moveType === 'かくとう')
  const effectiveDefenderTypes: TypeName[] = scrappyActive
    ? baseDefenderTypes.filter(t => t !== 'ゴースト')
    : baseDefenderTypes

  // 接地: じめん技に対して ひこうタイプ / 浮遊系特性の無効化を解除
  // うちおとす（個別トグル） または じゅうりょく（場全体） または くろいてっきゅう所持で発生
  const grounded = input.defenderGrounded === true || field.isGravity === true ||
    input.defenderItem === 'くろいてっきゅう'
  // フィールドの軽減（ミストのドラゴン・グラスのじしん系）は受ける側の接地が条件
  // （ひこう/ふゆう/ふうせんは非接地。かたやぶり系の技の間は ふゆう が無視されるため接地扱い:
  //   Showdown `Pokemon#isGrounded` の `!this.battle.suppressingAbility(this)`）
  const defenderGroundedForTerrain = resolveDefenderGroundedForTerrain({
    types: effectiveDefenderTypes,
    ability: defenderAbility,
    item: input.defenderItem,
    grounded: input.defenderGrounded,
    isGravity: field.isGravity,
    attackerAbility,
  })

  // 接地中はひこうタイプのじめん無効化を解除（他タイプの相性は維持）
  const groundEffectiveTypes: TypeName[] =
    moveType === 'じめん' && grounded
      ? effectiveDefenderTypes.filter(t => t !== 'ひこう')
      : effectiveDefenderTypes
  // ふゆう / うなぎのぼり: じめん技を無効化（接地時 または かたやぶり系特性で解除）
  const hasLevitateLikeGroundImmunity = isLevitateLikeAbility(defenderAbility)
  const levitateImmuneToGround =
    hasLevitateLikeGroundImmunity && moveType === 'じめん' &&
    !grounded && !isMoldBreaker(attackerAbility)
  const airBalloonImmuneToGround =
    input.defenderItem === 'ふうせん' && moveType === 'じめん' && !grounded
  // タイプ／フラグ単位の無効化特性（ちょすい・ぼうおん等）。かたやぶり系で貫通される
  const abilityTypeImmune =
    !isMoldBreaker(attackerAbility) &&
    (TYPE_IMMUNITY_ABILITIES[defenderAbility] === moveType ||
     isFlagImmuneAbility(defenderAbility, move))

  // タイプ相性（フリーズドライ・フライングプレスを含む。ロールに依存しないため 1 回だけ解決）
  const typeEff = resolveMoveTypeEffectiveness(
    moveType,
    move.special,
    move.special === 'freeze-dry' ? effectiveDefenderTypes : groundEffectiveTypes,
  )

  // 無効タイプは0（へんげんじざい発動時は変換後タイプで判定）
  // フライングプレスは かくとう×ひこう の積なので、どちらかが無効なら 0
  let typeEffCheck: number = move.special === 'flying-press'
    ? typeEff
    : getTypeEffectiveness(moveType, groundEffectiveTypes)
  if (move.special === 'freeze-dry') {
    // みずタイプへの無効化はない（こおりに免疫なし）
    typeEffCheck = typeEffCheck === 0 ? 0 : 1  // 0以外はすべて有効
  }
  // 浮遊系特性: じめん技を無効化（接地・かたやぶり系で解除済みの場合は false）
  if (levitateImmuneToGround || airBalloonImmuneToGround || abilityTypeImmune) typeEffCheck = 0
  return {
    moveType,
    terrainPulseActive,
    attackerGrounded,
    defenderGrounded: defenderGroundedForTerrain,
    typeEff,
    immune: typeEffCheck === 0,
  }
}
