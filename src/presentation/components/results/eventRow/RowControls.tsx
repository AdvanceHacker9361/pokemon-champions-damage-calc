import { useRef, useState } from 'react'
import { EventInsertPopover } from '../EventInsertMenu'
import { RowActionMenu } from '../RowActionMenu'
import type { InsertEventCtx } from '../eventInsertActions'

export function RowControls({
  idx, total, insertCtx, onInsertAfter, onMoveUp, onMoveDown, onRemove,
}: {
  idx: number
  total: number
  insertCtx: InsertEventCtx
  onInsertAfter: (key: string) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  const [insertOpen, setInsertOpen] = useState(false)
  const insertButtonRef = useRef<HTMLButtonElement>(null)

  function handleSelect(key: string) {
    setInsertOpen(false)
    insertButtonRef.current?.focus()
    onInsertAfter(key)
  }

  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      <button
        ref={insertButtonRef}
        type="button"
        onClick={() => setInsertOpen(v => !v)}
        aria-haspopup="menu"
        aria-expanded={insertOpen}
        className="icon-btn hover:!text-accent"
        aria-label="このイベントの直後に挿入"
        title="直後に挿入"
      >＋</button>
      {insertOpen && (
        <EventInsertPopover
          ctx={insertCtx}
          anchor={insertButtonRef}
          onSelect={handleSelect}
          onClose={() => setInsertOpen(false)}
        />
      )}

      {/* デスクトップ: 移動 → 区切り → 削除（削除は hover 時のみ危険色） */}
      <div className="hidden items-center gap-1 sm:flex">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={idx === 0}
          className="icon-btn"
          aria-label="イベントを上へ移動"
          title="上へ"
        >↑</button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={idx === total - 1}
          className="icon-btn"
          aria-label="イベントを下へ移動"
          title="下へ"
        >↓</button>
        <span className="ml-1 border-l border-edge pl-1.5">
          <button
            type="button"
            onClick={onRemove}
            className="icon-btn hover:!bg-[var(--danger-1-bg)] hover:!text-danger-1"
            aria-label="イベントを削除"
            title="削除"
          >✕</button>
        </span>
      </div>

      {/* モバイル: ⋯ メニューへ集約（削除の誤タップ防止） */}
      <div className="flex items-center sm:hidden">
        <RowActionMenu
          canMoveUp={idx > 0}
          canMoveDown={idx < total - 1}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onRemove={onRemove}
        />
      </div>
    </div>
  )
}
