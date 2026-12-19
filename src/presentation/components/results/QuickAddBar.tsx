import { useRef, useState } from 'react'
import {
  QUICK_ADD_ACTIONS,
  findInsertEventAction,
  type InsertEventActionDef,
  type InsertEventCtx,
} from './eventInsertActions'
import { EventInsertPopover } from './EventInsertMenu'

const TONE_TEXT: Record<InsertEventActionDef['tone'], string> = {
  warning: 'text-warning hover:border-warning',
  success: 'text-success hover:border-success',
  accent: 'text-accent hover:border-accent-border',
}

const QUICK_BTN =
  'inline-flex h-8 items-center whitespace-nowrap rounded border border-edge bg-surface-3 px-2.5 text-xs font-medium transition-colors sm:h-7 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-border'

/**
 * タイムライン直下の「クイック追加」バー（V5.0.0）。
 * 頻出アクションを直接ボタンで、残り（全14アクションを ctx で出し分け）を「＋その他」の
 * ポップオーバーで、いずれも時系列の末尾へ追加する。
 */
export function QuickAddBar({
  ctx,
  onSelect,
}: {
  ctx: InsertEventCtx
  /** INSERT_EVENT_ACTIONS のキー。呼び出し側が末尾追加としてディスパッチする */
  onSelect: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)

  return (
    <div role="group" aria-label="クイック追加" className="flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-[11px] font-medium text-fg-subtle">クイック追加:</span>
      {QUICK_ADD_ACTIONS.map(q => {
        const action = findInsertEventAction(q.key)
        if (!action) return null
        return (
          <button
            key={q.key}
            type="button"
            onClick={() => onSelect(q.key)}
            title={q.title}
            className={`${QUICK_BTN} ${TONE_TEXT[action.tone]}`}
          >
            {q.label}
          </button>
        )
      })}
      <button
        ref={moreRef}
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${QUICK_BTN} text-fg-muted hover:border-accent-border hover:text-accent`}
      >
        ＋その他 ▾
      </button>
      {open && (
        <EventInsertPopover
          ctx={ctx}
          anchor={moreRef}
          onSelect={key => { setOpen(false); moreRef.current?.focus(); onSelect(key) }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
