import type { SubstituteGhostItem } from '@/presentation/hooks/useBattleSequence'
import { substituteItemTexts } from './substituteGhostText'

export interface SubstituteGhostRowProps {
  items: SubstituteGhostItem[]
}

/**
 * みがわり（身代わり）の作成/失敗・被弾・破壊・貫通を示す読み取り専用のゴースト行。
 * 身代わりHPはエンジンの同時分布内で乱数に応じて変わるため、直前のイベント（ステップ）の
 * 統計を表示する（`BerryGhostRow` と同じ見た目）。
 */
export function SubstituteGhostRow({ items }: SubstituteGhostRowProps) {
  const lines = items.flatMap((item, i) =>
    substituteItemTexts(item).map((text, j) => ({ key: `${item.side}-${i}-${j}`, text, step: item.stepLabel })),
  )
  if (lines.length === 0) return null
  const showStep = new Set(items.map(item => item.stepLabel)).size > 1
  return (
    <div
      aria-label="みがわり"
      className="ml-7 flex items-start gap-2 border-l-2 border-dashed border-edge py-0.5 pl-2"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        {lines.map(line => (
          <div
            key={line.key}
            className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-fg-faint"
            title={`ステップ: ${line.step}`}
          >
            <span className="rounded border border-edge px-1 text-[10px] text-fg-faint" title="みがわりの状態から自動で計算される項目。確率はこのステップでの割合">
              自動
            </span>
            <span className="min-w-0 break-words">{line.text}</span>
            {showStep && (
              <span className="min-w-0 truncate text-[10px]">@ {line.step}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
