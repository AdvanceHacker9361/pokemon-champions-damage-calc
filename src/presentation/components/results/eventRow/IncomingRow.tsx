import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import type { GlaiveRushScale } from '@/domain/calculators/GlaiveRushState'
import { TimelineRow } from './TimelineRow'
import { GlaiveRushHint, Hint } from './rowParts'
import { INPUT_CLASS, type RowFrameProps } from './rowStyles'

export function IncomingRow({
  ev, frame, glaiveRush, defenderMoveOptions, incomingEffects, onUpdate,
}: {
  ev: Extract<ProgressionEvent, { kind: 'incoming' }>
  frame: RowFrameProps
  glaiveRush?: GlaiveRushScale
  defenderMoveOptions: string[]
  incomingEffects?: string
  onUpdate: (patch: Partial<ProgressionEvent>) => void
}) {
  const hasMoveOptions = defenderMoveOptions.length > 0
  return (
    <TimelineRow {...frame} side="defender" hint={glaiveRush?.doubled ? <GlaiveRushHint /> : undefined}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-warning">攻撃側被ダメ</span>
        <select
          value={ev.moveName ?? ''}
          onChange={e => onUpdate({ moveName: e.target.value || null })}
          className={`${INPUT_CLASS} min-w-[8rem] max-w-full`}
          disabled={!hasMoveOptions}
          aria-label="被ダメの技"
        >
          <option value="">{hasMoveOptions ? '技を選択' : '防御側の技未設定'}</option>
          {defenderMoveOptions.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        {incomingEffects && <span className="text-xs text-fg-muted">{incomingEffects}</span>}
        <label className="flex min-h-8 cursor-pointer items-center gap-1 sm:min-h-7">
          <input
            type="checkbox"
            checked={ev.crit}
            onChange={e => onUpdate({ crit: e.target.checked })}
            className="accent-accent"
          />
          <span className="text-[11px] text-fg-muted">急所</span>
        </label>
      </div>
      {!hasMoveOptions && (
        <Hint>防御側の「攻撃側被ダメ用の技」から追加してください</Hint>
      )}
    </TimelineRow>
  )
}
