import type { MoveData, MultiHitData } from '@/domain/models/Move'
import type { StatKey } from '@/domain/models/Pokemon'
import { jumpToElement } from '@/presentation/hooks/jumpToElement'
import { SelfStatChangeButton } from '../SelfStatChangeButton'
import { toggleCls } from './rowStyles'

interface RowActionsProps {
  moveName: string
  moveRecord: MoveData | undefined
  multiHit: MultiHitData | null | undefined
  isAlwaysCrit: boolean
  isCritical: boolean
  onToggleCritical: () => void
  attackerAbility: string
  attackerRanks: Record<string, number>
  setAttackerRank: (stat: StatKey, value: number) => void
  multiHitExpanded: boolean
  onToggleMultiHit: () => void
  rollsExpanded: boolean
  onToggleRolls: () => void
  added: boolean
  onAdd: () => void
  addedCount: number
}

/** 3行目右側: 急所・自ステ変化・連続技・乱数・加算・時系列ジャンプ */
export function RowActions(p: RowActionsProps) {
  const { moveRecord, multiHit } = p
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
      {p.isAlwaysCrit ? (
        <span className="inline-flex h-8 items-center rounded border border-warning bg-surface-3 px-2 text-xs font-semibold text-warning sm:h-7">
          確定急所
        </span>
      ) : (
        <button
          type="button"
          onClick={p.onToggleCritical}
          aria-pressed={p.isCritical}
          className={toggleCls(p.isCritical, 'border-warning text-warning')}
          title="急所ダメージに切り替え"
        >
          急所
        </button>
      )}
      {/* 使用後の自ステータス変化ボタン（りゅうせいぐん・フレアソング等: 単一） */}
      {moveRecord?.selfStatDrop && (
        <SelfStatChangeButton
          key={moveRecord.selfStatDrop.stat}
          stat={moveRecord.selfStatDrop.stat}
          stages={moveRecord.selfStatDrop.stages}
          attackerAbility={p.attackerAbility}
          attackerRanks={p.attackerRanks}
          setAttackerRank={p.setAttackerRank}
        />
      )}
      {/* 使用後の自ステータス変化ボタン（アーマーキャノン等: 複数） */}
      {moveRecord?.selfStatDrops?.map(({ stat, stages }) => (
        <SelfStatChangeButton
          key={stat}
          stat={stat}
          stages={stages}
          attackerAbility={p.attackerAbility}
          attackerRanks={p.attackerRanks}
          setAttackerRank={p.setAttackerRank}
        />
      ))}
      {multiHit?.type === 'variable' && (
        <button
          type="button"
          onClick={p.onToggleMultiHit}
          aria-pressed={p.multiHitExpanded}
          className={toggleCls(p.multiHitExpanded)}
          title="連続技 KO確率"
        >
          {p.multiHitExpanded ? '▲' : '▼'}連続技
        </button>
      )}
      <button
        type="button"
        onClick={p.onToggleRolls}
        aria-pressed={p.rollsExpanded}
        className={toggleCls(p.rollsExpanded)}
        title="16乱数を表示"
      >
        {p.rollsExpanded ? '▲' : '▼'}乱数
      </button>
      <button
        type="button"
        onClick={p.onAdd}
        aria-label={`${p.moveName}をダメージ進行へ追加`}
        className={`h-8 min-w-[5.25rem] rounded border px-2.5 text-xs font-medium transition-colors sm:h-7 ${
          p.added
            ? 'border-accent bg-accent-bg text-accent'
            : 'border-accent-border bg-surface-3 text-accent hover:bg-accent-bg'
        }`}
      >
        {p.added ? '✓ 追加済' : '+ 加算'}
      </button>
      {p.addedCount > 0 && (
        <>
          <span className="count-pill" aria-label={`時系列に追加済み ${p.addedCount}回`}>×{p.addedCount}</span>
          <button
            type="button"
            onClick={() => jumpToElement('damage-progression')}
            className="h-8 rounded px-1.5 text-[11px] text-accent hover:underline sm:h-7"
          >
            時系列へ↓
          </button>
        </>
      )}
    </div>
  )
}
