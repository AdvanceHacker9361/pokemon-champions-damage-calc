import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { useDismissable } from './popover'

/**
 * 「?」ボタンで開閉する軽量な説明ポップオーバー。
 * Escape / 外側クリックで閉じる。説明を title 属性に隠さずモバイルでも読めるようにする。
 */
export function HelpPopover({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const close = useCallback(() => setOpen(false), [])
  useDismissable(panelRef, triggerRef, close, { enabled: open })

  return (
    <span className="relative inline-flex">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        className="icon-btn !min-w-8 rounded-full font-semibold sm:!min-w-7"
      >
        ?
      </button>
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={label}
          className="absolute left-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-edge bg-surface-1 p-3 text-xs leading-relaxed text-fg-muted shadow-lg"
        >
          {children}
        </div>
      )}
    </span>
  )
}
