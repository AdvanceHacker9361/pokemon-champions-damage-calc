import { useEffect } from 'react'
import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { resolveFocusChargeVisibility, type PanelLabel } from './panelConditions'

/** 手段がなくなったら（技を外した・特性を変えた）状態も解除し、隠れたまま補正が残らないようにする */
export function useResetHiddenToggles(store: PokemonStore, label: PanelLabel) {
  const { showFocusEnergyToggle, showChargeToggle } = resolveFocusChargeVisibility(store, label)
  useEffect(() => {
    if (label !== '攻撃側') return
    if (!showFocusEnergyToggle && store.focusEnergyActive) store.setFocusEnergyActive(false)
    if (!showChargeToggle && store.chargeActive) store.setChargeActive(false)
  }, [label, showFocusEnergyToggle, showChargeToggle, store])
}
