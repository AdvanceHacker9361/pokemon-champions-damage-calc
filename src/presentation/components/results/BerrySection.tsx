import { useEffect, useRef, useState } from 'react'
import {
  useProgressionStore,
  type BerryConfig,
  type BerrySide,
} from '@/presentation/store/progressionStore'

function ConstBar({ value, maxHp }: { value: number; maxHp: number }) {
  const pct = maxHp > 0 ? Math.min(100, (value / maxHp) * 100) : 0
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${pct}%`, backgroundColor: 'var(--success)' }}
      />
    </div>
  )
}

function hpPercentText(value: number, maxHp: number): string {
  if (maxHp <= 0) return '0.0%'
  return `${(value / maxHp * 100).toFixed(1)}%`
}

function readNonNegative(raw: string): number {
  const value = Number(raw)
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

function readPercent(raw: string): number {
  const value = Number(raw)
  if (!Number.isFinite(value)) return 1
  return Math.max(1, Math.min(100, value))
}

const STEP_BTN =
  'inline-flex h-8 w-8 items-center justify-center rounded bg-surface-3 text-xs text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg sm:h-7 sm:w-7'
const PRESET_BTN =
  'h-8 rounded border border-edge bg-surface-3 px-2 text-xs text-fg-muted transition-colors sm:h-7'

export interface BerrySectionProps {
  /** 編集対象の側 */
  side: BerrySide
  /** 対象側の最大HP（プリセットの回復量算出・プレビューに使用） */
  maxHp: number
}

/**
 * きのみ設定（攻撃側・防御側それぞれ独立の `BerryConfig` を編集する）。
 *
 * ほおぶくろは冪等なトグル。ストアのスキーマは変えず、ONの間に上乗せ中のボーナス量
 * （`bonus`）だけをコンポーネント側に持つ。ストアには常に「基本量 + ボーナス」の合計を書く。
 */
export function BerrySection({ side, maxHp }: BerrySectionProps) {
  const berry: BerryConfig = useProgressionStore(
    s => (side === 'attacker' ? s.attackerBerry : s.defenderBerry)
  )
  const setBerry = useProgressionStore(s => s.setBerry)
  const addEventAfter = useProgressionStore(s => s.addEventAfter)
  const sideLabel = side === 'attacker' ? '攻撃側' : '防御側'

  const quarter = Math.floor(maxHp / 4)
  const third = Math.floor(maxHp / 3)

  /** ほおぶくろで現在上乗せ中の量。null = OFF */
  const [bonus, setBonusState] = useState<number | null>(null)
  // effect 内で古い値を掴まないよう、同期的に読める ref にも持つ
  const bonusRef = useRef<number | null>(null)
  function setBonus(v: number | null): void {
    bonusRef.current = v
    setBonusState(v)
  }
  const cheekOn = bonus !== null
  const applied = bonus ?? 0
  const baseAmount = Math.max(0, berry.amount - applied)

  // 外部リセット（クリア・タブ復元など）で合計が 0 や上乗せ量未満になったらトグルを解除
  useEffect(() => {
    if (bonus !== null && berry.amount < bonus) setBonus(null)
  }, [berry.amount, bonus])
  // 最大HPが変わったら（ON中は）上乗せ量を同じ規則で再計算して合計へ反映
  useEffect(() => {
    const old = bonusRef.current
    if (old === null || old === third) return
    const current = useProgressionStore.getState()
    const amount = (side === 'attacker' ? current.attackerBerry : current.defenderBerry).amount
    setBonus(third)
    setBerry(side, { amount: Math.max(0, amount - old) + third })
  }, [third, bonus, setBerry, side])

  function toggleCheekPouch(): void {
    if (cheekOn) {
      setBerry(side, { amount: baseAmount })
      setBonus(null)
    } else {
      setBerry(side, { amount: berry.amount + third })
      setBonus(third)
    }
  }

  function applyPreset(amount: number, thresholdPct: number): void {
    setBerry(side, { amount: amount + applied, thresholdPct })
  }

  function addRecycle(): void {
    addEventAfter(null, { kind: 'rearmBerry', side })
  }

  const hasBerry = berry.amount > 0

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex-shrink-0 text-xs text-fg-muted">オボン/混乱実</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => setBerry(side, { amount: Math.max(0, berry.amount - 1) })}
            aria-label="きのみ回復量を減らす"
          >−</button>
          <input
            type="number"
            min={0}
            value={berry.amount}
            onChange={e => setBerry(side, { amount: readNonNegative(e.target.value) })}
            aria-label="きのみ回復量"
            className="input-base h-8 w-16 px-1 text-center text-xs tabular-nums sm:h-7"
          />
          <button
            type="button"
            className={STEP_BTN}
            onClick={() => setBerry(side, { amount: berry.amount + 1 })}
            aria-label="きのみ回復量を増やす"
          >+</button>
        </div>
        <span className="text-xs text-fg-muted">HP≤</span>
        <input
          type="number"
          min={1}
          max={100}
          value={berry.thresholdPct}
          onChange={e => setBerry(side, { thresholdPct: readPercent(e.target.value) })}
          className="input-base h-8 w-14 px-1 text-center text-xs tabular-nums sm:h-7"
          aria-label="きのみ発動しきい値（%）"
        />
        <span className="text-xs text-fg-muted">%で1回限り</span>
      </div>

      <p className="text-[11px] text-fg-muted">
        {sideLabel}のHPがしきい値以下へ減った時点で1回だけ自動発動し、以後は消費されます。
      </p>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => applyPreset(quarter, 50)}
          className={`${PRESET_BTN} hover:border-success hover:text-success`}
          title={`オボンのみ: HP≤50% で +${quarter} (1/4)`}
        >
          オボン<span className="ml-1 text-fg-subtle">HP≤50% / +1/4</span>
        </button>
        <button
          type="button"
          onClick={() => applyPreset(third, 25)}
          className={`${PRESET_BTN} hover:border-success hover:text-success`}
          title={`混乱実: HP≤25% で +${third} (1/3)`}
        >
          混乱実<span className="ml-1 text-fg-subtle">HP≤25% / +1/3</span>
        </button>
        <button
          type="button"
          onClick={() => applyPreset(third, 50)}
          className={`${PRESET_BTN} hover:border-accent hover:text-accent`}
          title={`くいしんぼう: 混乱実が HP≤50% で発動 (+${third})`}
        >
          +くいしんぼう<span className="ml-1 text-fg-subtle">→HP≤50%</span>
        </button>
        <button
          type="button"
          onClick={toggleCheekPouch}
          aria-pressed={cheekOn}
          disabled={!hasBerry && !cheekOn}
          className={`h-8 rounded border px-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:h-7 ${
            cheekOn
              ? 'border-accent-border bg-accent-bg text-accent'
              : 'border-edge bg-surface-3 text-fg-muted hover:border-accent hover:text-accent'
          }`}
        >
          {cheekOn ? '✓ ' : ''}ほおぶくろ (+1/3: +{third})
        </button>
      </div>
      {cheekOn && (
        <p className="text-[11px] tabular-nums text-fg-muted">
          合計 {berry.amount} = きのみ {baseAmount} ＋ ほおぶくろ {applied}
        </p>
      )}

      {hasBerry && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <label className="flex min-h-8 cursor-pointer items-center gap-1.5" title="はんすう: 次のターン終了時にもう一度発動（計2回）">
            <input
              type="checkbox"
              checked={berry.cudChew}
              onChange={e => setBerry(side, { cudChew: e.target.checked })}
              className="accent-accent"
            />
            <span className="text-fg-muted">はんすう（2回）</span>
          </label>
          <span className="flex items-center gap-1" title="しゅうかく/ものひろい: 各ターン終了時に再装填">
            <span className="text-fg-muted">しゅうかく:</span>
            {[
              { label: 'なし', v: 0 },
              { label: '50%', v: 0.5 },
              { label: '晴/物拾', v: 1 },
            ].map(o => (
              <button
                key={o.label}
                type="button"
                onClick={() => setBerry(side, { harvestChance: o.v })}
                aria-pressed={berry.harvestChance === o.v}
                className={`h-8 rounded border px-2 text-xs transition-colors sm:h-7 ${
                  berry.harvestChance === o.v
                    ? 'border-accent-border bg-accent-bg text-accent'
                    : 'border-edge bg-surface-3 text-fg-muted hover:bg-surface-2'
                }`}
              >
                {o.label}
              </button>
            ))}
          </span>
        </div>
      )}

      {hasBerry && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <div className="flex-1"><ConstBar value={berry.amount} maxHp={maxHp} /></div>
            <span className="text-xs tabular-nums text-success">
              {hpPercentText(berry.amount, maxHp)}
            </span>
          </div>
          <button
            type="button"
            onClick={addRecycle}
            className="h-8 rounded border border-edge bg-surface-3 px-3 text-xs text-fg-muted transition-colors hover:border-accent hover:text-accent sm:h-7"
          >
            ＋ リサイクルを時系列に追加
          </button>
          <p className="text-[11px] text-fg-muted">
            リサイクル（手動再装填）を時系列の末尾に挿入します。↑↓で位置を調整できます。
          </p>
        </div>
      )}
    </div>
  )
}
