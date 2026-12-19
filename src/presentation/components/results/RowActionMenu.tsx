import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { computePopoverPosition, useDismissable, type PopoverPosition } from './popover'

const MENU_WIDTH = 168

/**
 * モバイル用の行操作メニュー「⋯」（上へ移動 / 下へ移動 / この行を削除）。
 * 削除ボタンを常時並べて誤タップさせないため、メニューに集約する。
 */
export function RowActionMenu({
  canMoveUp, canMoveDown, onMoveUp, onMoveDown, onRemove,
}: {
  canMoveUp: boolean
  canMoveDown: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const [pos, setPos] = useState<PopoverPosition | null>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismissable(menuRef, triggerRef, close, { enabled: open })

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const el = triggerRef.current
    if (!el) return
    // メニューは右寄せ（トリガーの右端に揃える）
    const rect = el.getBoundingClientRect()
    setPos(computePopoverPosition(
      { ...rect, left: rect.right - MENU_WIDTH },
      { width: window.innerWidth, height: window.innerHeight },
      MENU_WIDTH,
    ))
  }, [open])

  function run(action: () => void) {
    setOpen(false)
    triggerRef.current?.focus()
    action()
  }

  const itemClass =
    'min-h-9 w-full rounded px-2.5 py-1.5 text-left text-xs text-fg-muted transition-colors hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30'

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="行の操作メニュー"
        className="icon-btn"
      >
        ⋯
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="行の操作"
          className="fixed z-50 max-h-[min(22rem,65vh)] overflow-y-auto rounded-lg border border-edge bg-surface-1 p-1 shadow-lg"
          style={{
            left: pos?.left ?? 0,
            top: pos?.top,
            bottom: pos?.bottom,
            width: MENU_WIDTH,
            visibility: pos ? 'visible' : 'hidden',
          }}
        >
          <button type="button" role="menuitem" disabled={!canMoveUp} onClick={() => run(onMoveUp)} className={itemClass}>
            上へ移動
          </button>
          <button type="button" role="menuitem" disabled={!canMoveDown} onClick={() => run(onMoveDown)} className={itemClass}>
            下へ移動
          </button>
          <div className="my-1 border-t border-edge" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run(onRemove)}
            className={`${itemClass} hover:text-danger-1`}
          >
            この行を削除
          </button>
        </div>
      )}
    </>
  )
}
