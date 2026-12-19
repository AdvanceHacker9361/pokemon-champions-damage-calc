import { useEffect, type RefObject } from 'react'

/**
 * アンカー付きポップオーバーの位置計算（純関数）。
 *
 * - 下の空きが 280px 未満で、上の空きのほうが大きいときは上方向へ展開（Flip）
 * - 横方向は画面端（左 8px / 右 12px の余白）からはみ出さないよう補正
 */

export interface AnchorRect {
  left: number
  right: number
  top: number
  bottom: number
}

export interface ViewportSize {
  width: number
  height: number
}

export interface PopoverPosition {
  left: number
  /** 下方向展開のときの top（上方向のときは undefined） */
  top?: number
  /** 上方向展開のときの bottom（下方向のときは undefined） */
  bottom?: number
  placement: 'below' | 'above'
}

export const POPOVER_FLIP_THRESHOLD = 280
export const POPOVER_GAP = 6
const EDGE_LEFT = 8
const EDGE_RIGHT = 12

export function computePopoverPosition(
  rect: AnchorRect,
  viewport: ViewportSize,
  popoverWidth: number,
): PopoverPosition {
  const spaceBelow = viewport.height - rect.bottom
  const spaceAbove = rect.top
  const left = Math.max(EDGE_LEFT, Math.min(rect.left, viewport.width - popoverWidth - EDGE_RIGHT))
  if (spaceBelow < POPOVER_FLIP_THRESHOLD && spaceAbove > spaceBelow) {
    return { left, bottom: viewport.height - rect.top + POPOVER_GAP, placement: 'above' }
  }
  return { left, top: rect.bottom + POPOVER_GAP, placement: 'below' }
}

/**
 * ポップオーバー本体の外側クリック / Escape で閉じる（トリガー自身のクリックは除外）。
 * 常時マウントされるトリガー側で使うときは `enabled` に開閉状態を渡す（閉じている間は購読しない）。
 */
export function useDismissable(
  menuRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  options: { returnFocusOnEscape?: boolean; enabled?: boolean } = {},
) {
  const { returnFocusOnEscape = true, enabled = true } = options
  useEffect(() => {
    if (!enabled) return
    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node
      if (menuRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      onClose()
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      onClose()
      if (returnFocusOnEscape) anchorRef.current?.focus()
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuRef, anchorRef, onClose, returnFocusOnEscape, enabled])
}
