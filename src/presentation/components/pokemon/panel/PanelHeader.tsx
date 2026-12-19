import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { TypeBadge } from '@/presentation/components/shared/Badge'
import { MegaToggle } from '../MegaToggle'

interface PanelHeaderProps {
  store: PokemonStore
  label: '攻撃側' | '防御側'
  onOpenRegister: () => void
  onOpenLibrary: () => void
}

/** パネルヘッダー（ラベル・タイプバッジ・メガ切替・登録/個体ボタン） */
export function PanelHeader({ store, label, onOpenRegister, onOpenLibrary }: PanelHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xs font-medium text-fg-muted flex-shrink-0">{label}</h2>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
        {store.pokemonId && (
          <>
            {store.types.map(t => <TypeBadge key={t} type={t} />)}
            <MegaToggle
              isMega={store.isMega}
              canMega={store.canMega}
              availableMegas={store.availableMegas}
              megaKey={store.megaKey}
              onChange={store.setMega}
              onFormChange={store.setMegaForm}
            />
            <button
              type="button"
              onClick={onOpenRegister}
              className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3"
              title="現在の構成を個体として登録"
            >
              登録
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onOpenLibrary}
          className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3"
          title="登録済みの個体を開く"
        >
          個体
        </button>
      </div>
    </div>
  )
}
