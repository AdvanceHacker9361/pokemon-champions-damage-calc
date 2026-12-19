import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  INSERT_EVENT_GROUP_LABELS,
  partitionInsertActions,
  type InsertEventActionDef,
  type InsertEventCtx,
} from './eventInsertActions'
import { computePopoverPosition, useDismissable, type PopoverPosition } from './popover'

/**
 * イベント挿入メニューの描画コンポーネント。
 * アクション定義（単一情報源）は `eventInsertActions.ts` にある。
 * - クイック追加バーの「＋その他」: 末尾追加
 * - 各行の「＋」ボタン: そのイベント直後へ挿入
 * どちらもこの `EventInsertPopover` を使う。
 */

function toneClass(tone: InsertEventActionDef['tone']) {
  switch (tone) {
    case 'warning':
      return 'hover:text-warning'
    case 'success':
      return 'hover:text-success'
    case 'accent':
    default:
      return 'hover:text-accent'
  }
}

export const INSERT_POPOVER_WIDTH = 232

export function EventInsertPopover({
  ctx,
  onSelect,
  onClose,
  anchor,
}: {
  ctx: InsertEventCtx
  onSelect: (key: string) => void
  onClose: () => void
  /** ポップオーバーの基準位置となる要素（通常は開いた「＋」ボタン） */
  anchor: React.RefObject<HTMLElement | null>
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [pos, setPos] = useState<PopoverPosition | null>(null)
  const [deferredOpen, setDeferredOpen] = useState(false)

  const { primary, deferred } = partitionInsertActions(ctx)
  // キーボード移動の対象: プライマリ + 展開中の折りたたみ項目
  const navigable = [...primary.flatMap(g => g.actions), ...(deferredOpen ? deferred : [])]

  useLayoutEffect(() => {
    const el = anchor.current
    if (!el) return
    setPos(computePopoverPosition(
      el.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      INSERT_POPOVER_WIDTH,
    ))
  }, [anchor])

  useLayoutEffect(() => {
    itemRefs.current[0]?.focus()
  }, [])

  const close = useCallback(() => onClose(), [onClose])
  useDismissable(menuRef, anchor, close)

  function focusIndex(i: number) {
    if (navigable.length === 0) return
    const clamped = (i + navigable.length) % navigable.length
    itemRefs.current[clamped]?.focus()
  }

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        focusIndex(index + 1)
        break
      case 'ArrowUp':
        e.preventDefault()
        focusIndex(index - 1)
        break
      case 'Home':
        e.preventDefault()
        focusIndex(0)
        break
      case 'End':
        e.preventDefault()
        focusIndex(navigable.length - 1)
        break
      case 'Tab':
        onClose()
        break
    }
  }

  function renderItem(action: InsertEventActionDef) {
    const navIndex = navigable.indexOf(action)
    return (
      <button
        key={action.key}
        ref={node => { if (navIndex >= 0) itemRefs.current[navIndex] = node }}
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => onSelect(action.key)}
        onKeyDown={e => navIndex >= 0 && handleKeyDown(e, navIndex)}
        title={action.title}
        className={`min-h-9 rounded px-2 py-1.5 text-left text-xs text-fg-muted transition-colors hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none sm:min-h-7 sm:py-1 ${toneClass(action.tone)}`}
      >
        {action.label}
      </button>
    )
  }

  const style: React.CSSProperties = {
    left: pos?.left ?? 0,
    top: pos?.top,
    bottom: pos?.bottom,
    width: INSERT_POPOVER_WIDTH,
    maxWidth: 'calc(100vw - 16px)',
    visibility: pos ? 'visible' : 'hidden',
  }

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="イベントを挿入"
      data-placement={pos?.placement}
      className="fixed z-50 max-h-[min(22rem,65vh)] overflow-y-auto overscroll-contain rounded-lg border border-edge bg-surface-1 p-1.5 shadow-lg"
      style={style}
    >
      {primary.map(({ group, actions }) => (
        <div key={group} className="mb-1 last:mb-0">
          <div className="px-2 py-1 text-[11px] font-medium text-fg-subtle">
            {INSERT_EVENT_GROUP_LABELS[group]}
          </div>
          <div className="flex flex-col">{actions.map(renderItem)}</div>
        </div>
      ))}
      {deferred.length > 0 && (
        <details
          className="mt-1 border-t border-edge pt-1"
          onToggle={e => setDeferredOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary className="cursor-pointer select-none rounded px-2 py-1.5 text-[11px] text-fg-subtle hover:bg-surface-3">
            条件未設定の項目を表示 ({deferred.length})
          </summary>
          <div className="flex flex-col">{deferred.map(renderItem)}</div>
        </details>
      )}
    </div>
  )
}
