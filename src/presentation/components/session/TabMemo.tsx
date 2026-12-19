import { useState } from 'react'
import { useSessionStore } from '@/presentation/store/sessionStore'
import { AccumExportButton } from '@/presentation/components/results/AccumExportButton'

export function TabMemo() {
  const [isOpen, setIsOpen] = useState(false)
  const activeTabId = useSessionStore(s => s.activeTabId)
  const tabs = useSessionStore(s => s.tabs)
  const updateMemo = useSessionStore(s => s.updateMemo)

  const tab = tabs.find(t => t.id === activeTabId)
  const memo = tab?.memo ?? ''

  if (!activeTabId) return null

  const firstLine = memo.split('\n').find(l => l.trim() !== '') ?? ''
  const hasMemo = memo.trim() !== ''

  return (
    <div className="mb-2">
      <div className="flex min-h-[2rem] items-center gap-3">
        <button
          type="button"
          onClick={() => setIsOpen(v => !v)}
          aria-expanded={isOpen}
          aria-controls="tab-memo-editor"
          className="flex h-8 min-w-0 items-center gap-1.5 rounded px-1 text-xs text-fg-muted transition-colors hover:text-fg sm:h-7"
        >
          {hasMemo ? (
            <>
              <span aria-hidden="true" className="text-[11px]">{isOpen ? '▼' : '▶'}</span>
              <span className="shrink-0 font-semibold">メモ</span>
              {!isOpen && <span className="max-w-[16rem] truncate text-fg-subtle sm:max-w-[28rem]">{firstLine}</span>}
            </>
          ) : (
            <span>{isOpen ? '▼ メモを閉じる' : '＋ 構築メモを追加'}</span>
          )}
        </button>
        <AccumExportButton />
      </div>
      {isOpen && (
        <textarea
          id="tab-memo-editor"
          className="mt-1.5 w-full input-base text-xs font-mono resize-none leading-relaxed"
          rows={5}
          value={memo}
          onChange={e => updateMemo(activeTabId, e.target.value)}
          placeholder="メモを入力... (# 見出し, - リスト, `コード` など)"
          aria-label="構築メモ"
          autoFocus
        />
      )}
    </div>
  )
}
