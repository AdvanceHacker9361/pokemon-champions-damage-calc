import type { MoveData } from '@/domain/models/Move'

/** かたやぶり系: 相手の特性（ふゆう等）を無効化する特性 */
const MOLD_BREAKER_ABILITIES = new Set(['かたやぶり', 'ターボブレイズ', 'テラボルテージ'])

/**
 * かたやぶり系（相手の特性を無視する特性）かを判定する。
 * 文字列比較の重複を避けるため、計算内の全判定とユースケース層からこの関数を使う。
 */
export function isMoldBreaker(ability: string | null | undefined): boolean {
  return ability != null && MOLD_BREAKER_ABILITIES.has(ability)
}

/**
 * もらいびの「ほのお威力アップ状態」が有効か。
 * 特性もらいび＋発動トグル（従来経路）または引き継ぎフラグのどちらか（×1.5 は 1 回だけ）
 */
export function isFlashFireBoostActive(
  attackerAbility: string,
  abilityActivated: boolean | undefined,
  flashFireBoosted: boolean | undefined,
): boolean {
  return (attackerAbility === 'もらいび' && abilityActivated === true) || flashFireBoosted === true
}

/** へんげんじざい系（技タイプ＝自分のタイプに変換される特性） */
const PROTEAN_LIKE_ABILITIES = new Set(['へんげんじざい', 'リベロ'])

/**
 * へんげんじざい / リベロ など「使用技のタイプに自分のタイプが変わる」特性かを判定する。
 * 文字列比較の重複を避けるため、UI・ユースケース層からもこの関数を利用する。
 */
export function isProteanLike(ability: string | null | undefined): boolean {
  return ability != null && PROTEAN_LIKE_ABILITIES.has(ability)
}

/** まもるを貫通する（接触技 ×0.25 で当たる）特性。Champions 仕様 */
const PROTECT_PIERCING_ABILITIES = new Set(['かんつうドリル', 'ふかしのこぶし'])

/**
 * かんつうドリル / ふかしのこぶし の まもる貫通が発動しているか
 * （手動トグル `attackerAbilityActivated` ∧ 接触技）
 */
export function isProtectPiercingActive(
  attackerAbility: string,
  activated: boolean | undefined,
  move: Pick<MoveData, 'flags'>,
): boolean {
  return activated === true && PROTECT_PIERCING_ABILITIES.has(attackerAbility) && move.flags.contact
}
