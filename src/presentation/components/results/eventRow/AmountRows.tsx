import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import { TimelineRow } from './TimelineRow'
import { Hint, SourceBadge } from './rowParts'
import { INPUT_CLASS, readNonNegative, type RowFrameProps, type RowSide } from './rowStyles'

const RECOVER_FRACTIONS = [
  { label: '1/3', num: 1, den: 3 },
  { label: '1/2', num: 1, den: 2 },
  { label: '2/3', num: 2, den: 3 },
]

export function LeechSeedRow({
  ev, frame,
}: {
  ev: Extract<ProgressionEvent, { kind: 'leechSeed' }>
  frame: RowFrameProps
}) {
  // レガシー表示専用（V3.18.0 でカタログ方式へ統合済み。挿入UIは撤去、既存イベントの表示のみ維持）
  const arrow = ev.direction === 'fromAttacker' ? '攻→防' : '防→攻'
  return (
    <TimelineRow {...frame} side={ev.direction === 'fromAttacker' ? 'attacker' : 'defender'}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold text-success">{ev.label ?? `宿り木 (${arrow})`}</span>
        <SourceBadge source={ev.source} />
        {ev.amount !== undefined && (
          <span className="font-mono tabular-nums text-fg-muted">{ev.amount}</span>
        )}
        <span className="text-[11px] text-fg-muted">
          {ev.direction === 'fromAttacker'
            ? '防御側 -1/8 → 攻撃側 +同量'
            : '攻撃側 -1/8 → 防御側 +同量'}
        </span>
      </div>
    </TimelineRow>
  )
}

type ConstRecoverEvent = Extract<
  ProgressionEvent,
  { kind: 'defenderConst' | 'attackerConst' | 'defenderRecover' | 'attackerRecover' }
>

const LABELS: Record<ConstRecoverEvent['kind'], { text: string; color: string }> = {
  defenderConst:   { text: '防御側ダメ', color: 'text-warning' },
  attackerConst:   { text: '攻撃側ダメ', color: 'text-warning' },
  defenderRecover: { text: '防御側回復', color: 'text-success' },
  attackerRecover: { text: '攻撃側回復', color: 'text-success' },
}

/** 定数ダメ / 回復 系（量の入力欄つき） */
export function ConstRecoverRow({
  ev, frame, attackerMaxHp, defenderMaxHp, onUpdate,
}: {
  ev: ConstRecoverEvent
  frame: RowFrameProps
  attackerMaxHp: number
  defenderMaxHp: number
  onUpdate: (patch: Partial<ProgressionEvent>) => void
}) {
  const meta = LABELS[ev.kind]
  const rowSide: RowSide = ev.kind === 'attackerConst' || ev.kind === 'attackerRecover' ? 'attacker' : 'defender'
  // 回復イベントには再生技（つきのひかり等）用の天候プリセット（1/2・1/3・2/3）を表示
  const isRecover = ev.kind === 'defenderRecover' || ev.kind === 'attackerRecover'
  const recoverBaseHp = ev.kind === 'attackerRecover' ? attackerMaxHp : defenderMaxHp
  const showPresets = isRecover && recoverBaseHp > 0
  return (
    <TimelineRow
      {...frame}
      side={rowSide}
      hint={showPresets
        ? <Hint>再生技の目安: 1/2=通常・じこさいせい系 / 1/3=つきのひかり（雨・砂・雪） / 2/3=つきのひかり（晴れ）</Hint>
        : undefined}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`font-semibold ${meta.color}`}>{ev.label ?? meta.text}</span>
        <SourceBadge source={ev.source} />
        <input
          type="number"
          min={0}
          value={ev.amount}
          onChange={e => onUpdate({ amount: readNonNegative(e.target.value) })}
          aria-label={`${meta.text}の量`}
          className={`${INPUT_CLASS} w-20 text-center font-mono tabular-nums`}
        />
        {showPresets && RECOVER_FRACTIONS.map(f => {
          const val = Math.floor(recoverBaseHp * f.num / f.den)
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => onUpdate({ amount: val })}
              className="h-7 rounded border border-edge bg-surface-3 px-1.5 text-[11px] text-fg-muted transition-colors hover:border-success hover:text-success"
              title={`再生技: ${f.label} 回復 (${val})`}
            >
              {f.label}<span className="ml-0.5 tabular-nums text-fg-subtle">{val}</span>
            </button>
          )
        })}
      </div>
    </TimelineRow>
  )
}
