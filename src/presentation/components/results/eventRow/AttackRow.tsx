import { ReflectSourceEditor } from './ReflectSourceEditor'
import type { ResolvedEvent } from '@/presentation/hooks/useBattleSequence'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import type { TurnRange } from '@/domain/models/PassiveEffect'
import type { GlaiveRushScale } from '@/domain/calculators/GlaiveRushState'
import { TimelineRow } from './TimelineRow'
import { UsageStepper } from './UsageStepper'
import { GlaiveRushHint, TurnChip } from './rowParts'
import type { RowFrameProps } from './rowStyles'

export function AttackRow({
  resolved, ev, frame, turnRange, glaiveRush, onSetAttackUsages,
}: {
  ev: Extract<ProgressionEvent, { kind: 'attack' }>
  frame: RowFrameProps
  turnRange?: TurnRange
  resolved?: ResolvedEvent
  glaiveRush?: GlaiveRushScale
  onSetAttackUsages: (id: string, usages: number) => void
}) {
  // きょけんとつげきの自動補正はロールへ適用されるため、表示レンジも同じ倍率に合わせる
  const dmgMult = glaiveRush?.factor ?? 1
  const subMin = Math.round(ev.minDmg * dmgMult) * ev.usages
  const subMax = Math.round(ev.maxDmg * dmgMult) * ev.usages
  return (
    <TimelineRow {...frame} side="attacker" hint={resolved?.ruleText ? <ReflectSourceEditor row={resolved} /> : glaiveRush?.doubled ? <GlaiveRushHint /> : undefined}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TurnChip turnRange={turnRange} />
        <span className="min-w-[8rem] flex-1 truncate font-medium text-fg">{ev.label}</span>
        {ev.damageRule?.type !== 'user-hp' && ev.damageRule?.type !== 'reflect' && <UsageStepper usages={ev.usages} onChange={n => onSetAttackUsages(ev.id, n)} />}
        <span className="font-mono tabular-nums text-fg-muted">{resolved?.ruleText ?? (subMin + '〜' + subMax)}</span>
      </div>
    </TimelineRow>
  )
}
