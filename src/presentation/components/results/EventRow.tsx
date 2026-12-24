import type { ResolvedEvent } from '@/presentation/hooks/useBattleSequence'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import type { TurnRange } from '@/domain/models/PassiveEffect'
import type { InsertEventCtx } from './eventInsertActions'
import type { GlaiveRushScale } from '@/domain/calculators/GlaiveRushState'
import { AttackRow } from './eventRow/AttackRow'
import { IncomingRow } from './eventRow/IncomingRow'
import {
  MegaEvolveRow, PainSplitRow, RearmBerryRow, SetupTurnRow, SubstituteRow,
} from './eventRow/TurnEventRows'
import { ConstRecoverRow, LeechSeedRow } from './eventRow/AmountRows'
import type { RowFrameProps } from './eventRow/rowStyles'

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
  resolved?: ResolvedEvent
  glaiveRush?: GlaiveRushScale
  incomingEffects?: string
}

/** イベント種別ごとの行コンポーネントへ振り分けるだけの薄いコンポーネント */
export function EventRow({
  ev, idx, total,
  isHighlighted, turnRange, insertCtx,
  attackerMaxHp, defenderMaxHp, defenderMoveOptions,
  attackerMegaOptions, defenderMegaOptions,
  onSetAttackUsages, onRemove, onMoveUp, onMoveDown, onInsertAfter, onUpdate,
  resolved, glaiveRush, incomingEffects,
}: EventRowProps) {
  const frame: RowFrameProps = { idx, total, isHighlighted, insertCtx, onInsertAfter, onMoveUp, onMoveDown, onRemove }

  switch (ev.kind) {
    case 'attack':
      return (
        <AttackRow resolved={resolved}
          ev={ev} frame={frame} turnRange={turnRange}
          glaiveRush={glaiveRush} onSetAttackUsages={onSetAttackUsages}
        />
      )
    case 'painSplit':
      return <PainSplitRow frame={frame} />
    case 'incoming':
      return (
        <IncomingRow resolved={resolved} turnRange={turnRange}
          ev={ev} frame={frame} glaiveRush={glaiveRush}
          defenderMoveOptions={defenderMoveOptions} incomingEffects={incomingEffects} onUpdate={onUpdate}
        />
      )
    case 'setupTurn':
      return <SetupTurnRow ev={ev} frame={frame} turnRange={turnRange} onUpdate={onUpdate} />
    case 'substitute':
      return (
        <SubstituteRow
          ev={ev} frame={frame} turnRange={turnRange}
          attackerMaxHp={attackerMaxHp} defenderMaxHp={defenderMaxHp}
        />
      )
    case 'megaEvolve':
      return (
        <MegaEvolveRow
          ev={ev} frame={frame}
          options={ev.side === 'attacker' ? attackerMegaOptions : defenderMegaOptions}
          onUpdate={onUpdate}
        />
      )
    case 'rearmBerry':
      return <RearmBerryRow ev={ev} frame={frame} />
    case 'leechSeed':
      return <LeechSeedRow ev={ev} frame={frame} />
    case 'defenderConst':
    case 'attackerConst':
    case 'defenderRecover':
    case 'attackerRecover':
      return (
        <ConstRecoverRow
          ev={ev} frame={frame}
          attackerMaxHp={attackerMaxHp} defenderMaxHp={defenderMaxHp} onUpdate={onUpdate}
        />
      )
  }
}
