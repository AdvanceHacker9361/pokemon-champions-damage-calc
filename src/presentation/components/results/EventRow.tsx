import { useRef, useState, type ReactNode } from 'react'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import type { TurnRange } from '@/domain/models/PassiveEffect'
import { EventInsertPopover } from './EventInsertMenu'
import { RowActionMenu } from './RowActionMenu'
import type { InsertEventCtx } from './eventInsertActions'
import type { GlaiveRushScale } from '@/domain/calculators/GlaiveRushState'
import { substituteEventText } from './substituteGhostText'

const RECOVER_FRACTIONS = [
  { label: '1/3', num: 1, den: 3 },
  { label: '1/2', num: 1, den: 2 },
  { label: '2/3', num: 2, den: 3 },
]

function readNonNegative(raw: string): number {
  const value = Number(raw)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

export interface EventRowProps {
  ev: ProgressionEvent
  idx: number
  total: number
  isHighlighted: boolean
  turnRange?: TurnRange
  insertCtx: InsertEventCtx
  attackerMaxHp: number
  defenderMaxHp: number
  defenderMoveOptions: string[]
  attackerMegaOptions: MegaPokemonRecord[]
  defenderMegaOptions: MegaPokemonRecord[]
  onSetAttackUsages: (id: string, usages: number) => void
  onRemove: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  /** このイベントの直後へ挿入する。key は INSERT_EVENT_ACTIONS のキー */
  onInsertAfter: (key: string) => void
  onUpdate: (patch: Partial<ProgressionEvent>) => void
  /** きょけんとつげき後の状態によるこの行のダメージ補正（倍率・2倍状態か） */
  glaiveRush?: GlaiveRushScale
  incomingEffects?: string
}

/** 行の持ち主（左アクセントバーの色）。攻撃側=accent / 防御側=warning / 共通=neutral */
type RowSide = 'attacker' | 'defender' | 'shared'

const SIDE_BORDER: Record<RowSide, string> = {
  attacker: 'border-l-accent',
  defender: 'border-l-[var(--warning)]',
  shared: 'border-l-[var(--neutral)]',
}

/** attack/setupTurn/substitute 行の「T{n}」チップ。usages>1 の attack は「T{a}–{b}」 */
function TurnChip({ turnRange }: { turnRange?: TurnRange }) {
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
function Hint({ children }: { children: ReactNode }) {
  return <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-fg-muted">{children}</div>
}

function TimelineRow({
  idx, total, side, isHighlighted, children, hint,
  insertCtx, onInsertAfter,
  onMoveUp, onMoveDown, onRemove,
}: {
  idx: number
  total: number
  side: RowSide
  isHighlighted: boolean
  children: ReactNode
  hint?: ReactNode
  insertCtx: InsertEventCtx
  onInsertAfter: (key: string) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  return (
    <div
      className={`grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-2 rounded-md border border-l-[3px] border-edge px-2 py-1.5 text-xs transition-colors ${SIDE_BORDER[side]} ${
        isHighlighted ? 'bg-accent-bg ring-1 ring-accent-border' : 'bg-surface-2'
      }`}
    >
      <span className="pt-1 text-right font-mono tabular-nums text-fg-subtle">{idx + 1}</span>
      <div className="min-w-0">
        {children}
        {hint}
      </div>
      <RowControls
        idx={idx}
        total={total}
        insertCtx={insertCtx}
        onInsertAfter={onInsertAfter}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRemove={onRemove}
      />
    </div>
  )
}

const INPUT_CLASS = 'input-base h-8 px-1.5 text-xs sm:h-7'

/** ×N の回数ステッパー（攻撃行） */
function UsageStepper({ usages, onChange }: { usages: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(usages - 1)}
        disabled={usages <= 1}
        className="icon-btn"
        aria-label="回数を減らす"
        title="回数を減らす"
      >−</button>
      <span className="min-w-[2rem] text-center font-mono font-medium tabular-nums text-accent">×{usages}</span>
      <button
        type="button"
        onClick={() => onChange(usages + 1)}
        disabled={usages >= 9}
        className="icon-btn"
        aria-label="回数を増やす"
        title="回数を増やす"
      >+</button>
    </div>
  )
}

export function EventRow({
  ev, idx, total,
  isHighlighted, turnRange, insertCtx,
  attackerMaxHp, defenderMaxHp, defenderMoveOptions,
  attackerMegaOptions, defenderMegaOptions,
  onSetAttackUsages, onRemove, onMoveUp, onMoveDown, onInsertAfter, onUpdate,
  glaiveRush, incomingEffects,
}: EventRowProps) {
  const rowProps = { idx, total, isHighlighted, insertCtx, onInsertAfter, onMoveUp, onMoveDown, onRemove }
  const glaiveHint = glaiveRush?.doubled ? <GlaiveRushHint /> : undefined

  if (ev.kind === 'attack') {
    // きょけんとつげきの自動補正はロールへ適用されるため、表示レンジも同じ倍率に合わせる
    const dmgMult = glaiveRush?.factor ?? 1
    const subMin = Math.round(ev.minDmg * dmgMult) * ev.usages
    const subMax = Math.round(ev.maxDmg * dmgMult) * ev.usages
    return (
      <TimelineRow {...rowProps} side="attacker" hint={glaiveHint}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <TurnChip turnRange={turnRange} />
          <span className="min-w-[8rem] flex-1 truncate font-medium text-fg">{ev.label}</span>
          <UsageStepper usages={ev.usages} onChange={n => onSetAttackUsages(ev.id, n)} />
          <span className="font-mono tabular-nums text-fg-muted">{subMin}〜{subMax}</span>
        </div>
      </TimelineRow>
    )
  }

  if (ev.kind === 'painSplit') {
    return (
      <TimelineRow
        {...rowProps}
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

  if (ev.kind === 'incoming') {
    const hasMoveOptions = defenderMoveOptions.length > 0
    return (
      <TimelineRow {...rowProps} side="defender" hint={glaiveHint}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-warning">攻撃側被ダメ</span>
          <select
            value={ev.moveName ?? ''}
            onChange={e => onUpdate({ moveName: e.target.value || null } as Partial<ProgressionEvent>)}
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
              onChange={e => onUpdate({ crit: e.target.checked } as Partial<ProgressionEvent>)}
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

  if (ev.kind === 'setupTurn') {
    const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
    return (
      <TimelineRow {...rowProps} side={ev.side}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <TurnChip turnRange={turnRange} />
          <span className="font-semibold text-fg-muted">{sideLabel}補助技</span>
          <input
            type="text"
            value={ev.label ?? ''}
            onChange={e => onUpdate({ label: e.target.value } as Partial<ProgressionEvent>)}
            placeholder="補助技名"
            aria-label={`${sideLabel}補助技名`}
            className={`${INPUT_CLASS} min-w-[7rem] max-w-full`}
          />
          <span className="text-[11px] text-fg-muted">ターン経過</span>
        </div>
      </TimelineRow>
    )
  }

  if (ev.kind === 'substitute') {
    const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
    const maxHp = ev.side === 'attacker' ? attackerMaxHp : defenderMaxHp
    return (
      <TimelineRow
        {...rowProps}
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

  if (ev.kind === 'megaEvolve') {
    const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
    const options = ev.side === 'attacker' ? attackerMegaOptions : defenderMegaOptions
    const selectedMega = options.find(m => m.key === ev.megaKey)
    return (
      <TimelineRow {...rowProps} side={ev.side}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-accent">{sideLabel}メガシンカ</span>
          {options.length > 1 ? (
            <select
              value={ev.megaKey}
              onChange={e => onUpdate({ megaKey: e.target.value } as Partial<ProgressionEvent>)}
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

  if (ev.kind === 'rearmBerry') {
    const sideLabel = ev.side === 'attacker' ? '攻撃側' : '防御側'
    return (
      <TimelineRow {...rowProps} side={ev.side}>
        <span className="font-semibold text-success">リサイクル（{sideLabel}きのみ再装填）</span>
      </TimelineRow>
    )
  }

  if (ev.kind === 'leechSeed') {
    // レガシー表示専用（V3.18.0 でカタログ方式へ統合済み。挿入UIは撤去、既存イベントの表示のみ維持）
    const arrow = ev.direction === 'fromAttacker' ? '攻→防' : '防→攻'
    return (
      <TimelineRow {...rowProps} side={ev.direction === 'fromAttacker' ? 'attacker' : 'defender'}>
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

  // const / recover 系
  const labels: Record<string, { text: string; color: string }> = {
    defenderConst:   { text: '防御側ダメ', color: 'text-warning' },
    attackerConst:   { text: '攻撃側ダメ', color: 'text-warning' },
    defenderRecover: { text: '防御側回復', color: 'text-success' },
    attackerRecover: { text: '攻撃側回復', color: 'text-success' },
  }
  const meta = labels[ev.kind]
  const rowSide: RowSide = ev.kind === 'attackerConst' || ev.kind === 'attackerRecover' ? 'attacker' : 'defender'
  // 回復イベントには再生技（つきのひかり等）用の天候プリセット（1/2・1/3・2/3）を表示
  const isRecover = ev.kind === 'defenderRecover' || ev.kind === 'attackerRecover'
  const recoverBaseHp = ev.kind === 'attackerRecover' ? attackerMaxHp : defenderMaxHp
  const showPresets = isRecover && recoverBaseHp > 0
  return (
    <TimelineRow
      {...rowProps}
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
          onChange={e => onUpdate({ amount: readNonNegative(e.target.value) } as Partial<ProgressionEvent>)}
          aria-label={`${meta.text}の量`}
          className={`${INPUT_CLASS} w-20 text-center font-mono tabular-nums`}
        />
        {showPresets && RECOVER_FRACTIONS.map(f => {
          const val = Math.floor(recoverBaseHp * f.num / f.den)
          return (
            <button
              key={f.label}
              type="button"
              onClick={() => onUpdate({ amount: val } as Partial<ProgressionEvent>)}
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

/** きょけんとつげき後の2倍補正が自動適用された行の第2行目ヒント */
function GlaiveRushHint() {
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
function SourceBadge({ source }: { source?: 'manual' | 'background' | 'pinned' }) {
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

function RowControls({
  idx, total, insertCtx, onInsertAfter, onMoveUp, onMoveDown, onRemove,
}: {
  idx: number
  total: number
  insertCtx: InsertEventCtx
  onInsertAfter: (key: string) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}) {
  const [insertOpen, setInsertOpen] = useState(false)
  const insertButtonRef = useRef<HTMLButtonElement>(null)

  function handleSelect(key: string) {
    setInsertOpen(false)
    insertButtonRef.current?.focus()
    onInsertAfter(key)
  }

  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      <button
        ref={insertButtonRef}
        type="button"
        onClick={() => setInsertOpen(v => !v)}
        aria-haspopup="menu"
        aria-expanded={insertOpen}
        className="icon-btn hover:!text-accent"
        aria-label="このイベントの直後に挿入"
        title="直後に挿入"
      >＋</button>
      {insertOpen && (
        <EventInsertPopover
          ctx={insertCtx}
          anchor={insertButtonRef}
          onSelect={handleSelect}
          onClose={() => setInsertOpen(false)}
        />
      )}

      {/* デスクトップ: 移動 → 区切り → 削除（削除は hover 時のみ危険色） */}
      <div className="hidden items-center gap-1 sm:flex">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={idx === 0}
          className="icon-btn"
          aria-label="イベントを上へ移動"
          title="上へ"
        >↑</button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={idx === total - 1}
          className="icon-btn"
          aria-label="イベントを下へ移動"
          title="下へ"
        >↓</button>
        <span className="ml-1 border-l border-edge pl-1.5">
          <button
            type="button"
            onClick={onRemove}
            className="icon-btn hover:!bg-[var(--danger-1-bg)] hover:!text-danger-1"
            aria-label="イベントを削除"
            title="削除"
          >✕</button>
        </span>
      </div>

      {/* モバイル: ⋯ メニューへ集約（削除の誤タップ防止） */}
      <div className="flex items-center sm:hidden">
        <RowActionMenu
          canMoveUp={idx > 0}
          canMoveDown={idx < total - 1}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onRemove={onRemove}
        />
      </div>
    </div>
  )
}
