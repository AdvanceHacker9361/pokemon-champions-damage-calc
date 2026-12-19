import type { ReactNode } from 'react'
import type { TurnRange } from '@/domain/models/PassiveEffect'

/** attack/setupTurn/substitute 行の「T{n}」チップ。usages>1 の attack は「T{a}–{b}」 */
export function TurnChip({ turnRange }: { turnRange?: TurnRange }) {
  if (!turnRange || turnRange.startTurn <= 0) return null
  const text = turnRange.endTurn > turnRange.startTurn
    ? `T${turnRange.startTurn}–${turnRange.endTurn}`
    : `T${turnRange.startTurn}`
  return (
    <span
      className="flex-shrink-0 rounded border border-edge bg-surface-3 px-1 py-0.5 font-mono text-[11px] text-fg-muted tabular-nums"
      title={`ターン ${text.slice(1)}`}
    >
      {text}
    </span>
  )
}

/** 行の第2行目に出すインライン仕様ヒント（title 依存にしない） */
export function Hint({ children }: { children: ReactNode }) {
  return <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-fg-muted">{children}</div>
}

/** きょけんとつげき後の2倍補正が自動適用された行の第2行目ヒント */
export function GlaiveRushHint() {
  return (
    <Hint>
      <span className="flex-shrink-0 rounded border border-warning px-1 py-0.5 font-medium text-warning">
        きょけん後2倍適用中
      </span>
      <span>きょけんとつげき使用後のため、このダメージは2倍・必中として計算</span>
    </Hint>
  )
}

/** イベントの出自バッジ。`pinned` = 常時効果をイベント化して生成された行、`background` = 旧・背景効果（レガシー） */
export function SourceBadge({ source }: { source?: 'manual' | 'background' | 'pinned' }) {
  if (source === 'pinned') {
    return (
      <span
        className="rounded border border-accent-border bg-accent-bg px-1 py-0.5 text-[11px] text-accent"
        title="常時効果をイベント化して生成された行（自動適用されていた位置と同じ）"
      >
        固定
      </span>
    )
  }
  if (source === 'background') {
    return (
      <span className="rounded border border-accent-border bg-accent-bg px-1 py-0.5 text-[11px] text-accent">
        背景
      </span>
    )
  }
  return null
}
