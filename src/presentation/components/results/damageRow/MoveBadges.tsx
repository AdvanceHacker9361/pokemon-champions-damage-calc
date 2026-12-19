import type { MoveData, MultiHitData } from '@/domain/models/Move'
import type { TypeName } from '@/domain/models/Pokemon'
import { TypeBadge } from '@/presentation/components/shared/Badge'
import { chipCls } from './rowStyles'
import { multiHitBadgeText } from './rowDerived'

interface MoveBadgesProps {
  moveName: string
  displayMoveType: TypeName | null
  showPowerBadge: boolean
  resolvedBasePower: number
  multiHit: MultiHitData | null | undefined
  attackerAbility: string
  attackerItem: string | null
  moveRecord: MoveData | undefined
  substituteBypass: { bypass: boolean; detail: string }
  shellSideArmPhysical: boolean | undefined
  isParentalBond: boolean
}

/** 1行目左側: タイプバッジ + 技名 + 各種バッジ */
export function MoveBadges(p: MoveBadgesProps) {
  return (
    <div className="flex min-w-[min(100%,10rem)] flex-1 flex-wrap items-center gap-1.5">
      {p.displayMoveType && <TypeBadge type={p.displayMoveType} size="sm" />}
      <span className="block min-w-0 max-w-full truncate text-sm font-medium text-fg">{p.moveName}</span>
      {p.showPowerBadge && (
        <span className={`${chipCls} font-mono tabular-nums`}>威力{p.resolvedBasePower}</span>
      )}
      {p.multiHit && (
        <span className={chipCls}>
          {multiHitBadgeText(p.multiHit, p.attackerAbility, p.attackerItem)}
        </span>
      )}
      {p.moveRecord?.ignoreDefenseStages === true && (
        <span className={chipCls} title="相手の防御・特防ランク補正（上昇・低下とも）を無視して計算します">
          防御ランク無視
        </span>
      )}
      {p.substituteBypass.bypass && (
        <span className={chipCls} title={p.substituteBypass.detail}>みがわり貫通</span>
      )}
      {p.shellSideArmPhysical && (
        <span className={chipCls} title="物理で計算した方がダメージが大きいため、物理（接触）技として計算しています">
          物理化
        </span>
      )}
      {p.isParentalBond && <span className={chipCls}>おやこあい</span>}
    </div>
  )
}
