import type { ReactNode } from 'react'
import { RowControls } from './RowControls'
import { SIDE_BORDER, type RowFrameProps, type RowSide } from './rowStyles'

export function TimelineRow({
  idx, total, side, isHighlighted, children, hint,
  insertCtx, onInsertAfter,
  onMoveUp, onMoveDown, onRemove,
}: RowFrameProps & {
  side: RowSide
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <div
      className={`grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-2 rounded-md border border-l-[3px] border-edge px-2 py-1.5 text-xs transition-colors ${SIDE_BORDER[side]} ${
        isHighlighted ? 'bg-accent-bg ring-1 ring-accent-border' : 'bg-surface-2'
      }`}
    >
      <span className="pt-1 text-right font-mono tabular-nums text-fg-subtle">{idx + 1}</span>
      <div className="min-w-0">
        {children}
        {hint}
      </div>
      <RowControls
        idx={idx}
        total={total}
        insertCtx={insertCtx}
        onInsertAfter={onInsertAfter}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRemove={onRemove}
      />
    </div>
  )
}
