import { recoilRateLabel } from '@/domain/calculators/RecoilCalc'
import { drainRateLabel } from '@/domain/calculators/DrainCalc'

/** ばけのかわ発動ライン */
export function DisguiseLine({ label, flatDmg, defenderMaxHp }: {
  label: string
  flatDmg: number
  defenderMaxHp: number
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-fg-muted">
      <span>{label}</span>
      <span className="tabular-nums">
        内訳: 固定{flatDmg}（計算済み）
        <span className="ml-0.5">
          ({(flatDmg / defenderMaxHp * 100).toFixed(1)}%)
        </span>
      </span>
    </div>
  )
}

/** おやこあい内訳ライン（ばけのかわなし時のみ） */
export function ParentalBondLine({ rolls, childRolls }: { rolls: number[]; childRolls: number[] }) {
  return (
    <div className="mt-1 text-[11px] tabular-nums text-fg-muted">
      親: {rolls[0]}〜{rolls[rolls.length - 1]}
      <span className="mx-1">+</span>
      子: {childRolls[0]}〜{childRolls[childRolls.length - 1]}
      <span className="ml-1">= 合算</span>
    </div>
  )
}

/** 反動ダメージライン（反動技のみ・常時表示） */
export function RecoilLine({ range, rate, attackerMaxHp }: {
  range: { min: number; max: number }
  rate: number
  attackerMaxHp: number
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[11px] tabular-nums">
      <span className="text-danger-3">
        反動{recoilRateLabel(rate)}:
        <span className="ml-0.5 font-semibold">{range.min}〜{range.max}</span>
        {attackerMaxHp > 0 && (
          <span className="ml-1 text-fg-muted">
            ({(range.min / attackerMaxHp * 100).toFixed(1)}%〜{(range.max / attackerMaxHp * 100).toFixed(1)}%)
          </span>
        )}
      </span>
      {attackerMaxHp > 0 && (
        <span className="text-fg-muted">
          攻残HP {Math.max(0, attackerMaxHp - range.max)}〜{Math.max(0, attackerMaxHp - range.min)}/{attackerMaxHp}
        </span>
      )}
    </div>
  )
}

/** 吸収回復ライン（吸収技のみ・常時表示） */
export function DrainLine({ range, rate, attackerMaxHp }: {
  range: { min: number; max: number }
  rate: number
  attackerMaxHp: number
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[11px] tabular-nums">
      <span className="text-success">
        吸収{drainRateLabel(rate)}:
        <span className="ml-0.5 font-semibold">+{range.min}〜{range.max}</span>
        {attackerMaxHp > 0 && (
          <span className="ml-1 text-fg-muted">
            ({(range.min / attackerMaxHp * 100).toFixed(1)}%〜{(range.max / attackerMaxHp * 100).toFixed(1)}%)
          </span>
        )}
      </span>
      {attackerMaxHp > 0 && (
        <span className="text-fg-muted">
          攻HP回復（最大{attackerMaxHp}まで）
        </span>
      )}
    </div>
  )
}
