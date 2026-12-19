import { useState } from 'react'
import type { BerrySide } from '@/presentation/store/progressionStore'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { BerrySection } from './BerrySection'

export interface BerryTabProps {
  defenderMaxHp: number
  attackerMaxHp: number
}

/**
 * 「きのみ」タブ。対象トグル（防御側 / 攻撃側）で `BerrySection` の編集対象を切り替える。
 * 側を切り替えると `BerrySection` を作り直し、ほおぶくろ等のローカル状態を側ごとに独立させる。
 */
export function BerryTab({ defenderMaxHp, attackerMaxHp }: BerryTabProps) {
  const [side, setSide] = useState<BerrySide>('defender')
  const defenderOn = useProgressionStore(s => s.defenderBerry.amount > 0)
  const attackerOn = useProgressionStore(s => s.attackerBerry.amount > 0)

  const options: { value: BerrySide; label: string; on: boolean }[] = [
    { value: 'defender', label: '防御側', on: defenderOn },
    { value: 'attacker', label: '攻撃側', on: attackerOn },
  ]

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-fg-muted">対象</span>
        <div className="flex items-center overflow-hidden rounded border border-edge" role="group" aria-label="対象">
          {options.map(o => (
            <button
              key={o.value}
              type="button"
              onClick={() => setSide(o.value)}
              aria-pressed={side === o.value}
              className={`h-8 px-3 text-xs transition-colors sm:h-7 sm:px-2.5 ${
                side === o.value ? 'bg-accent-bg text-accent' : 'bg-surface-3 text-fg-muted hover:bg-surface-2'
              }`}
            >
              {o.label}
              {o.on && <span aria-hidden className="ml-1 text-success">●</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded border border-edge bg-surface-2 p-2">
        <BerrySection
          key={side}
          side={side}
          maxHp={side === 'attacker' ? attackerMaxHp : defenderMaxHp}
        />
      </div>
    </div>
  )
}
