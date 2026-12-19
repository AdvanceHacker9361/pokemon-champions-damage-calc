import type { DamageResult } from '@/domain/models/DamageResult'
import type { MultiHitData } from '@/domain/models/Move'
import { ParentalBondTable } from '../ParentalBondTable'
import { rollKoClass } from './rowStyles'
import { escalatingPowers, rollsHeading } from './rowDerived'

interface RollsPanelProps {
  isParentalBond: boolean
  isDisguiseIntact: boolean
  multiHit: MultiHitData | null | undefined
  displayEffectiveRolls: number[]
  perHitResults: DamageResult[] | undefined
  rolls: number[]
  childRolls: number[]
  defenderMaxHp: number
  pbExpanded: boolean
  onTogglePb: () => void
}

/** 「▼乱数」展開部（16乱数・段階威力の発別内訳・おやこあい親ロール/16×16表） */
export function RollsPanel(p: RollsPanelProps) {
  const { isParentalBond, isDisguiseIntact, defenderMaxHp, rolls } = p
  const powers = escalatingPowers(p.multiHit)
  return (
    <div className="mt-2 space-y-1.5 rounded bg-surface-3 p-2">
      {/* 実効ロール */}
      <div>
        <div className="mb-1 text-xs text-fg-muted">
          {rollsHeading(isParentalBond, isDisguiseIntact, p.multiHit)}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {p.displayEffectiveRolls.map((r, i) => (
            <span
              key={i}
              className={`rounded bg-surface-2 px-1 py-0.5 text-center text-xs tabular-nums ${rollKoClass(r, defenderMaxHp)}`}
            >
              {r}
            </span>
          ))}
        </div>
      </div>

      {/* 段階威力型: 各発の内訳 */}
      {powers && p.perHitResults && p.perHitResults.map((hr, idx) => (
        <div key={idx}>
          <div className="mb-1 text-xs text-fg-muted">
            {idx + 1}発目（威力{powers[idx]}）
          </div>
          <div className="grid grid-cols-4 gap-1">
            {Array.from(hr.rolls).map((r, i) => (
              <span key={i} className={`rounded bg-surface-2 px-1 py-0.5 text-center text-xs tabular-nums ${rollKoClass(r, defenderMaxHp)}`}>{r}</span>
            ))}
          </div>
        </div>
      ))}

      {/* おやこあい時: 親の素ロールを参考表示 */}
      {isParentalBond && (
        <div>
          <div className="mb-1 text-xs text-fg-muted">
            親ロール（参考）
          </div>
          <div className="grid grid-cols-4 gap-1">
            {rolls.map((r, i) => (
              <span key={i} className="rounded bg-surface-2 px-1 py-0.5 text-center text-xs tabular-nums text-fg-subtle">
                {r}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* おやこあい 16×16乱数表（ばけのかわなし時のみ） */}
      {isParentalBond && !isDisguiseIntact && (
        <div>
          <button
            type="button"
            onClick={p.onTogglePb}
            aria-expanded={p.pbExpanded}
            className="h-7 text-xs text-fg-muted transition-colors hover:text-fg"
          >
            {p.pbExpanded ? '▲' : '▼'} おやこあい 16×16乱数表
          </button>
          {p.pbExpanded && (
            <ParentalBondTable rolls={rolls} childRolls={p.childRolls} defenderHp={defenderMaxHp} />
          )}
        </div>
      )}
    </div>
  )
}
