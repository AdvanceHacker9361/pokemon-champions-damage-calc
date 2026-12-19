import { FLASH_FIRE, type PokemonStore } from '@/presentation/store/pokemonStore'
import {
  CHARGE_GRANTING_ABILITIES,
  CHARGE_MOVE,
  FOCUS_ENERGY_MOVE,
  TYPE_LOSS_TOGGLE_DEFS,
} from './panelConstants'

export type PanelLabel = '攻撃側' | '防御側'

/** きあいだめ / じゅうでん のトグルは、状態を得る手段（技・特性）があるときだけ表示する */
export function resolveFocusChargeVisibility(store: PokemonStore, label: PanelLabel) {
  const hasMove = (name: string) => store.moves.includes(name)
  const showFocusEnergyToggle = label === '攻撃側' && hasMove(FOCUS_ENERGY_MOVE)
  const showChargeToggle =
    label === '攻撃側' &&
    (hasMove(CHARGE_MOVE) || CHARGE_GRANTING_ABILITIES.has(store.effectiveAbility))
  return { showFocusEnergyToggle, showChargeToggle }
}

/** タイプ消失トグル: 該当タイプを持っている、または既に消失中のときだけ出す */
export function resolveTypeLossToggles(store: PokemonStore) {
  return TYPE_LOSS_TOGGLE_DEFS.filter(
    t => store.pokemonId != null && (store[t.key] || store.types.includes(t.type)),
  )
}

/**
 * もらいびの「ほのお威力アップ状態」はメガシンカ後も続く（2026/12/2 調整）。
 * 元の特性がもらいびでメガの特性が別のときだけ、引き継ぎトグルを出す（状態源は flashFireBoosted 1 つ）
 */
export function shouldShowFlashFireCarryToggle(store: PokemonStore): boolean {
  return store.isMega && store.abilityName === FLASH_FIRE && store.effectiveAbility !== FLASH_FIRE
}

/** うちおとす（接地）: 防御側がひこうタイプ or 浮遊系特性のときのみ表示 */
export function shouldShowGroundedToggle(store: PokemonStore, label: PanelLabel): boolean {
  return (
    label === '防御側' &&
    (store.types.includes('ひこう') ||
      store.effectiveAbility === 'ふゆう' ||
      store.effectiveAbility === 'うなぎのぼり')
  )
}
