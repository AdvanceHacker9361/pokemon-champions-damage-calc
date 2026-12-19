import { useState } from 'react'
import { passiveOriginSuffix, type PassiveEffect, type PassiveOrigin, type PassiveTiming } from '@/domain/models/PassiveEffect'
import { TIMING_BADGE } from './passiveCatalogUtils'

export interface PassiveEffectRowProps {
  testId: string
  mainLabel: string
  sources?: string
  timing: PassiveTiming
  amountPreview: string
  /** 丸め方式・累進の注記（行内に常時表示）。無ければ非表示 */
  amountNote?: string | null
  /** 現在の適用回数。0 = 未設定（この側では積まれていない） */
  count: number | 'all' | 0
  /** 「全」チップを出すか（turnEnd / perAttack のみ） */
  canAll: boolean
  /** 詳細（開始ターン）を出す対象の常時効果。未設定行では undefined */
  effect?: PassiveEffect
  onIncrement: () => void
  onDecrement: () => void
  onToggleAll: () => void
  onStartTurnChange?: (turn: number) => void
  /** カスタム行のみ: ✕ で丸ごと削除 */
  onDelete?: () => void
  /**
   * パネルの持ち物・状態異常から自動で効いているとき、その由来。
   * 指定時はステッパーの代わりに「自動（持ち物）」等のバッジを出す（回数は編集できない）。
   */
  autoOrigin?: PassiveOrigin
  /**
   * この効果の1回分を時系列の末尾へ手動イベントとして即時挿入するハンドラ。
   * 未指定ならボタンを描画しない（もうどく等の累進効果は対象外）。
   */
  onInsertNow?: () => void
}

const BTN = 'inline-flex h-8 min-w-9 flex-shrink-0 items-center justify-center rounded px-1.5 text-xs transition-colors sm:h-7 sm:min-w-7'

/**
 * 常時効果カタログの1行（Layer-2 カード）。
 * ラベル・発生源・タイミングバッジ・1適用あたりの実量・ステッパー（[−] N [+] / 全）を持つ。
 */
export function PassiveEffectRow({
  testId, mainLabel, sources, timing, amountPreview, amountNote,
  count, canAll, effect,
  onIncrement, onDecrement, onToggleAll, onStartTurnChange, onDelete, autoOrigin, onInsertNow,
}: PassiveEffectRowProps) {
  const [detailOpen, setDetailOpen] = useState(false)
  const isAuto = autoOrigin !== undefined
  const isActive = count !== 0 || isAuto
  const badge = TIMING_BADGE[timing]
  const countText = count === 'all' ? '全' : String(count)

  return (
    <div
      data-testid={testId}
      className={`rounded border px-2 py-1.5 transition-colors ${
        isActive ? 'border-accent-border bg-accent-bg' : 'border-edge bg-surface-2'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="min-w-0 flex-1 basis-[9rem]">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="text-xs font-semibold text-fg">{mainLabel}</span>
            <span
              className="whitespace-nowrap rounded border border-edge bg-surface-3 px-1 py-0.5 text-[11px] text-fg-muted"
              title={badge.title}
            >
              {badge.text}
            </span>
          </div>
          {sources && <div className="text-[11px] leading-tight text-fg-muted">{sources}</div>}
        </div>

        <div className="flex flex-col items-end leading-tight">
          <span className="whitespace-nowrap text-[11px] tabular-nums text-fg" data-testid={`${testId}-amount`}>
            {amountPreview}
          </span>
          {amountNote && <span className="whitespace-nowrap text-[11px] text-fg-muted">{amountNote}</span>}
        </div>

        <div className="flex flex-shrink-0 items-center gap-1 whitespace-nowrap">
          {isAuto ? (
            <span
              data-testid={`${testId}-auto`}
              className="whitespace-nowrap rounded border border-accent-border bg-accent-bg px-1.5 py-0.5 text-[11px] text-accent"
              title="攻撃側・防御側パネルの持ち物・状態異常から自動で適用されています（変更はパネル側で）"
            >
              自動{passiveOriginSuffix(autoOrigin)}
            </span>
          ) : (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={onDecrement}
                disabled={count === 0}
                className={`${BTN} bg-surface-3 text-fg-muted hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-30`}
                title="回数を減らす（1で削除）"
                aria-label={`${mainLabel} の回数を減らす`}
              >−</button>
              <span
                data-testid={`${testId}-count`}
                className={`w-6 text-center text-xs tabular-nums ${isActive ? 'font-semibold text-accent' : 'text-fg-muted'}`}
              >{countText}</span>
              <button
                type="button"
                onClick={onIncrement}
                className={`${BTN} bg-surface-3 text-fg-muted hover:bg-surface-2 hover:text-fg`}
                title="回数を増やす"
                aria-label={`${mainLabel} の回数を増やす`}
              >＋</button>
              {canAll && (
                <button
                  type="button"
                  onClick={onToggleAll}
                  aria-pressed={count === 'all'}
                  className={`${BTN} border ${
                    count === 'all'
                      ? 'border-accent-border bg-accent-bg text-accent'
                      : 'border-edge bg-surface-3 text-fg-muted hover:bg-surface-2'
                  }`}
                  title="時系列の全ターンに適用する"
                  aria-label={`${mainLabel} を全ターンに適用`}
                >全</button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className={`${BTN} bg-surface-3 text-fg-muted hover:text-danger-1`}
                  title="この効果を削除"
                  aria-label={`${mainLabel} を削除`}
                >✕</button>
              )}
            </div>
          )}
          {onInsertNow && (
            <button
              type="button"
              onClick={onInsertNow}
              data-testid={`${testId}-now`}
              aria-label={`${mainLabel} を即時挿入`}
              title="この効果の1回分を時系列の末尾に手動イベントとして挿入します（「開始時」と違い、後から加算した攻撃はこの後ろに並びます。↑↓で移動できます）"
              className={`${BTN} border border-edge bg-surface-3 text-fg-muted hover:border-accent-border hover:text-accent`}
            >即時</button>
          )}
        </div>
      </div>

      {isActive && effect && timing !== 'start' && (
        <div className="mt-1">
          <button
            type="button"
            aria-expanded={detailOpen}
            onClick={() => setDetailOpen(v => !v)}
            className="min-h-6 text-[11px] text-fg-muted hover:text-fg"
          >
            {detailOpen ? '▲ 詳細' : '▼ 詳細'}
          </button>
          {detailOpen && (
            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-fg-muted">
              <span>開始ターン</span>
              <input
                type="number"
                min={1}
                value={effect.startTurn}
                onChange={e => {
                  const n = Number(e.target.value)
                  onStartTurnChange?.(Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1)
                }}
                aria-label={`${mainLabel} の開始ターン`}
                className="input-base w-12 px-1 py-0.5 text-center text-[11px] tabular-nums"
              />
              <span>T 以降に適用</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
