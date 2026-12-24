/**
 * 「計算開始時点の状態」で既に発動している条件付き特性。
 * 防御側が HP 満タン前提のため、満タン条件の特性はデフォルト ON、
 * HP 減少が必要な特性は OFF とする。
 */
const INITIALLY_ACTIVATED_ABILITIES = new Set([
  'スロースタート',
  'マルチスケイル',   // HP満タン
  'ファントムガード', // HP満タン
  'ばけのかわ',       // 戦闘開始時は有効
])

export function defaultAbilityActivated(ability: string): boolean {
  return INITIALLY_ACTIVATED_ABILITIES.has(ability)
}

export const FLASH_FIRE = 'もらいび'

/**
 * 特性 `ability` に切り替わった直後の「特性条件」トグル値。
 * もらいびだけは「ほのお威力アップ状態」（flashFireBoosted）を写す — メガシンカの前後で状態を引き継ぐため
 */
export function abilityActivatedFor(ability: string, flashFireBoosted: boolean): boolean {
  return ability === FLASH_FIRE ? flashFireBoosted : defaultAbilityActivated(ability)
}

/**
 * もらいびの引き継ぎ（メガシンカ後で特性がもらいびでない）として計算に渡すべきか。
 * 特性がもらいびの間は従来の「特性条件」トグル（abilityActivated）経路で ×1.5 が乗るため false
 */
export function isFlashFireCarried(s: {
  flashFireBoosted?: boolean; abilityName: string; effectiveAbility: string
}): boolean {
  return s.flashFireBoosted === true && s.abilityName === FLASH_FIRE && s.effectiveAbility !== FLASH_FIRE
}

/** setAbilityActivated の部分更新（もらいびの特性条件トグルは「ほのお威力アップ状態」そのもの） */
export function abilityActivatedPatch(
  s: { effectiveAbility: string },
  v: boolean
): { abilityActivated: boolean; flashFireBoosted?: boolean } {
  return s.effectiveAbility === FLASH_FIRE
    ? { abilityActivated: v, flashFireBoosted: v }
    : { abilityActivated: v }
}

/** setFlashFireBoosted の部分更新 */
export function flashFireBoostedPatch(
  s: { effectiveAbility: string },
  v: boolean
): { flashFireBoosted: boolean; abilityActivated?: boolean } {
  return s.effectiveAbility === FLASH_FIRE
    ? { flashFireBoosted: v, abilityActivated: v }
    : { flashFireBoosted: v }
}
