import type { TypeName } from '@/domain/models/Pokemon'

/**
 * 技によるタイプの一時的・恒久的な消失。
 * - はねやすめ: そのターンの終わりまで ひこう タイプを失う（接地扱いにもなる）
 * - もえつきる: 使用後、交代するまで ほのお タイプを失う
 * - でんこうそうげき: 使用後、交代するまで でんき タイプを失う
 */
export interface TypeLossState {
  roostActive?: boolean
  burnedUp?: boolean
  doubleShocked?: boolean
}

export type PermanentTypeLossKey = 'burnedUp' | 'doubleShocked'

/** 使用後に自分のタイプを失う攻撃技 → 立つフラグ */
export const TYPE_LOSS_MOVES: Record<string, PermanentTypeLossKey> = {
  'もえつきる': 'burnedUp',
  'でんこうそうげき': 'doubleShocked',
}

export function hasTypeLoss(state: TypeLossState): boolean {
  return state.roostActive === true || state.burnedUp === true || state.doubleShocked === true
}

/**
 * タイプ消失を適用した実効タイプを返す（Showdown `setType` / `roost.onType` / `getTypes` 準拠）。
 * - もえつきる / でんこうそうげき: 該当タイプが「タイプなし（???）」に置き換わる。
 *   単タイプなら完全なタイプなし（空配列）＝すべての技が等倍・タイプ一致なし
 * - はねやすめ: ひこう を取り除く。ひこう単タイプは ノーマル になる（第5世代以降）。
 *   ただし先に もえつきる 等で「タイプなし」枠が残っている場合は ノーマル にならずタイプなしのまま
 *   （例: ほのお/ひこう が もえつきる → はねやすめ で完全なタイプなし）
 * 何も失っていなければ元の配列をそのまま返す（参照同一）。
 */
export function applyTypeLoss(types: readonly TypeName[], state: TypeLossState): TypeName[] {
  let result = types as TypeName[]
  let hasTypelessSlot = false

  const drop = (target: TypeName) => {
    if (!result.includes(target)) return false
    result = result.filter(t => t !== target)
    return true
  }

  if (state.burnedUp && drop('ほのお')) hasTypelessSlot = true
  if (state.doubleShocked && drop('でんき')) hasTypelessSlot = true
  if (state.roostActive && drop('ひこう')) {
    if (result.length === 0 && !hasTypelessSlot) result = ['ノーマル']
  }
  return result
}
