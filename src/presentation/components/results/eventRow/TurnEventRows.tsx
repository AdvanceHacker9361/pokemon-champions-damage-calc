import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import type { TurnRange } from '@/domain/models/PassiveEffect'
import { substituteEventText } from '../substituteGhostText'
import { TimelineRow } from './TimelineRow'
import { Hint, TurnChip } from './rowParts'
import { INPUT_CLASS, type RowFrameProps } from './rowStyles'

type OnUpdate = (patch: Partial<ProgressionEvent>) => void

export function PainSplitRow({ frame }: { frame: RowFrameProps }) {
  return (
    <TimelineRow
      {...frame}
      side="shared"
      hint={<Hint>その時点で追跡中の攻撃側HP・防御側HPの合計を2等分します（手入力は不要）</Hint>}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-accent">↺ 痛み分け</span>
        <span className="text-fg-muted">両者のHPを平均化</span>
      </div>
    </TimelineRow>
  )
}

export function SetupTurnRow({
  ev, frame, turnRange, onUpdate,
}: {
  ev: Extract<ProgressionEvent, { kind: 'setupTurn' }>
  frame: RowFrameProps
  turnRange?: TurnRange
  onUpdate: OnUpdate
}) {
  const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
  return (
    <TimelineRow {...frame} side={ev.side}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TurnChip turnRange={turnRange} />
        <span className="font-semibold text-fg-muted">{sideLabel}補助技</span>
        <input
          type="text"
          value={ev.label ?? ''}
          onChange={e => onUpdate({ label: e.target.value })}
          placeholder="補助技名"
          aria-label={`${sideLabel}補助技名`}
          className={`${INPUT_CLASS} min-w-[7rem] max-w-full`}
        />
        <span className="text-[11px] text-fg-muted">ターン経過</span>
      </div>
    </TimelineRow>
  )
}

export function SubstituteRow({
  ev, frame, turnRange, attackerMaxHp, defenderMaxHp,
}: {
  ev: Extract<ProgressionEvent, { kind: 'substitute' }>
  frame: RowFrameProps
  turnRange?: TurnRange
  attackerMaxHp: number
  defenderMaxHp: number
}) {
  const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
  const maxHp = ev.side === 'attacker' ? attackerMaxHp : defenderMaxHp
  return (
    <TimelineRow
      {...frame}
      side={ev.side}
      hint={<Hint>HP1/4以下・既に身代わりありは不発（失敗率は自動行に表示）</Hint>}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TurnChip turnRange={turnRange} />
        <span className="font-semibold text-fg-muted">🛡 みがわり（{sideLabel}）</span>
        {maxHp > 0 && (
          <span className="font-mono tabular-nums text-fg-muted">
            {substituteEventText(maxHp)}
          </span>
        )}
      </div>
    </TimelineRow>
  )
}

export function MegaEvolveRow({
  ev, frame, options, onUpdate,
}: {
  ev: Extract<ProgressionEvent, { kind: 'megaEvolve' }>
  frame: RowFrameProps
  /** この行の側のメガ形態候補 */
  options: MegaPokemonRecord[]
  onUpdate: OnUpdate
}) {
  const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
  const selectedMega = options.find(m => m.key === ev.megaKey)
  return (
    <TimelineRow {...frame} side={ev.side}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-accent">{sideLabel}メガシンカ</span>
        {options.length > 1 ? (
          <select
            value={ev.megaKey}
            onChange={e => onUpdate({ megaKey: e.target.value })}
            className={`${INPUT_CLASS} min-w-[8rem] max-w-full`}
            aria-label={`${sideLabel}のメガ形態`}
          >
            {options.map(mega => <option key={mega.key} value={mega.key}>{mega.name}</option>)}
          </select>
        ) : (
          <span className="text-fg-muted">{selectedMega?.name ?? ev.megaKey}</span>
        )}
        <span className="text-[11px] text-fg-muted">以降メガ後で計算</span>
      </div>
    </TimelineRow>
  )
}

export function RearmBerryRow({
  ev, frame,
}: {
  ev: Extract<ProgressionEvent, { kind: 'rearmBerry' }>
  frame: RowFrameProps
}) {
  const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
  return (
    <TimelineRow {...frame} side={ev.side}>
      <span className="font-semibold text-success">リサイクル（{sideLabel}きのみ再装填）</span>
    </TimelineRow>
  )
}
