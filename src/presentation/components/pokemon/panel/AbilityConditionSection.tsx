import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { isProteanLike } from '@/domain/calculators/DamageCalculator'
import { ProteanTypePicker } from '../ProteanTypePicker'
import { ACTIVATABLE_ABILITIES } from './panelConstants'
import { shouldShowFlashFireCarryToggle, type PanelLabel } from './panelConditions'

interface AbilityConditionSectionProps {
  store: PokemonStore
  label: PanelLabel
}

/** 特性発動トグル（条件付き特性のみ）+ へんげんじざい/リベロ補助 + もらいび引き継ぎ */
export function AbilityConditionSection({ store, label }: AbilityConditionSectionProps) {
  const abilityConditionLabel = ACTIVATABLE_ABILITIES[store.effectiveAbility]
  const showFlashFireCarryToggle = shouldShowFlashFireCarryToggle(store)

  return (
    <>
      {/* 特性発動トグル（条件付き特性のみ表示） */}
      {abilityConditionLabel && (
        <div className="space-y-2">
          <div>
            <label className="label block mb-1">特性条件</label>
            <button
              type="button"
              aria-pressed={store.abilityActivated}
              onClick={() => store.setAbilityActivated(!store.abilityActivated)}
              className={`min-h-8 sm:min-h-7 text-xs px-2 py-0.5 rounded border transition-colors ${
                store.abilityActivated
                  ? 'bg-accent-bg text-accent border-accent-border'
                  : 'text-fg-muted border-edge hover:bg-surface-3'
              }`}
            >
              {store.abilityActivated
                ? `✓ ${abilityConditionLabel}`
                : abilityConditionLabel}
            </button>
            {store.effectiveAbility === 'かるわざ' && store.abilityActivated && store.itemName && store.itemName !== 'なし' &&
              <p className="text-[11px] text-fg-muted">持ち物の効果も計算に入っています。失った後なら持ち物を「なし」に</p>}
          </div>
          {/* へんげんじざい / リベロ: 発動中かつ防御側（または攻撃側でタイプ選択を指定する場合）にタイプピッカーを表示 */}
          {isProteanLike(store.effectiveAbility) && store.abilityActivated && label === '防御側' && (
            <ProteanTypePicker
              value={store.proteanType}
              onChange={store.setProteanType}
            />
          )}
          {/* へんげんじざい / リベロ: 攻撃側はSTAB可変トグル（なし / 1.5倍） */}
          {isProteanLike(store.effectiveAbility) && store.abilityActivated && label === '攻撃側' && (
            <div>
              <label className="label block mb-1">タイプ一致補正</label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => store.setProteanStab(false)}
                  className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                    !store.proteanStab
                      ? 'bg-accent-bg text-accent border-accent-border'
                      : 'text-fg-muted border-edge hover:bg-surface-3'
                  }`}
                >
                  なし
                </button>
                <button
                  type="button"
                  onClick={() => store.setProteanStab(true)}
                  className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                    store.proteanStab
                      ? 'bg-accent-bg text-accent border-accent-border'
                      : 'text-fg-muted border-edge hover:bg-surface-3'
                  }`}
                >
                  ×1.5
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {showFlashFireCarryToggle && (
        <div>
          <label className="label block mb-1">メガシンカ前の特性</label>
          <button
            type="button"
            onClick={() => store.setFlashFireBoosted(!store.flashFireBoosted)}
            title="メガシンカ前に もらいび が発動していた場合、ほのお威力アップ状態はメガシンカ後も続く（2026/12/2 調整）"
            aria-pressed={store.flashFireBoosted}
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              store.flashFireBoosted
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {store.flashFireBoosted
              ? '✓ もらいび発動済み（ほのお×1.5 引き継ぎ）'
              : 'もらいび発動済み（ほのお×1.5 引き継ぎ）'}
          </button>
        </div>
      )}
    </>
  )
}
