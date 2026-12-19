import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'

interface DefenderMovesSectionProps {
  store: PokemonStore
  maxHP: number
  /** 開閉状態はポケモン未選択時も保持するため PokemonPanel 側が持つ */
  open: boolean
  onToggle: () => void
}

/** 攻撃側被ダメ用の技（防御側のみ。折りたたみ） */
export function DefenderMovesSection({ store, maxHP, open: showDefenderMoves, onToggle }: DefenderMovesSectionProps) {
  const defenderMoveNames = store.moves.filter((move): move is string => move !== null)
  const defenderMoveSummary =
    defenderMoveNames.length > 0
      ? `${defenderMoveNames.length}件: ${defenderMoveNames.slice(0, 2).join(' / ')}${defenderMoveNames.length > 2 ? ' ほか' : ''}`
      : '未設定'

  return (
    <div className="rounded border border-edge bg-surface-2">
      <button
        type="button"
        onClick={() => onToggle()}
        aria-expanded={showDefenderMoves}
        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors hover:bg-surface-3"
      >
        <span>
          <span className="label block">攻撃側被ダメ用の技</span>
          <span className="text-[11px] text-fg-subtle">{defenderMoveSummary}</span>
        </span>
        <span className="text-xs text-fg-muted whitespace-nowrap">
          {showDefenderMoves ? '閉じる' : '設定'}
        </span>
      </button>
      {showDefenderMoves && (
        <div className="border-t border-edge px-2 py-2">
          <MoveSlots
            moves={store.moves}
            setMove={store.setMove}
            movePowers={store.movePowers}
            setMovePower={store.setMovePower}
            side="defender"
            maxHP={maxHP}
          />
        </div>
      )}
    </div>
  )
}
