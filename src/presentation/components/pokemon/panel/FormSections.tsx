import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { FormToggle } from './FormToggle'

/** 特性由来のフォルム切替・状態（バトルスイッチ・マイティチェンジ・そうだいしょう） */
export function FormSections({ store }: { store: PokemonStore }) {
  return (
    <>
      {/* バトルスイッチ: シールド/ブレードフォルム切り替え */}
      {store.effectiveAbility === 'バトルスイッチ' && (
        <FormToggle
          options={[
            { label: 'シールドフォルム', active: !store.isBlade, onClick: () => store.setBlade(false) },
            { label: 'ブレードフォルム', active: store.isBlade, onClick: () => store.setBlade(true) },
          ]}
          description={store.isBlade ? '攻撃時（A・C↑ / B・D↓）' : '防御時（B・D↑ / A・C↓）'}
        />
      )}

      {/* マイティチェンジ: ナイーブ/マイティフォルム切り替え */}
      {store.effectiveAbility === 'マイティチェンジ' && (
        <FormToggle
          options={[
            { label: 'ナイーブフォルム', active: !store.isMighty, onClick: () => store.setMighty(false) },
            { label: 'マイティフォルム', active: store.isMighty, onClick: () => store.setMighty(true) },
          ]}
          description={store.isMighty ? '交代後（A160/B97/C106/D87）' : '交代前（A70/B72/C53/D62）'}
        />
      )}

      {/* そうだいしょう: 倒れた味方の数 */}
      {store.effectiveAbility === 'そうだいしょう' && (
        <div>
          <label className="label block mb-1">倒れた味方</label>
          <div className="flex gap-1.5">
            {([0, 1, 2] as const).map(v => (
              <button
                key={v}
                type="button"
                onClick={() => store.setSupremeOverlordBoost(v)}
                className={`flex-1 text-xs px-2 py-0.5 rounded border transition-colors ${
                  store.supremeOverlordBoost === v
                    ? 'bg-accent-bg text-accent border-accent-border font-medium'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                {v === 0 ? 'なし' : `×${(1 + v * 0.1).toFixed(1)}`}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-fg-subtle mt-0.5">
            {store.supremeOverlordBoost === 0
              ? '補正なし'
              : `A・C が ×${(1 + store.supremeOverlordBoost * 0.1).toFixed(1)} になります`}
          </p>
        </div>
      )}
    </>
  )
}
