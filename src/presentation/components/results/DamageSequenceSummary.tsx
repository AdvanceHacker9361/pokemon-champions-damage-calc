import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { SequenceResultPanel } from './SequenceResultPanel'

export function DamageSequenceSummary() {
  const attackerName = useAttackerStore(s => s.pokemonName)
  const defenderName = useDefenderStore(s => s.pokemonName)
  // showSequence はフックが 手動 + 導出（持ち物・状態異常）の常時効果・攻撃側きのみ込みで判定する
  const { result, showSequence } = useBattleSequence()

  if (!showSequence || !result) return null

  return (
    <section className="panel space-y-2 sm:space-y-3" aria-labelledby="battle-sequence-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="battle-sequence-heading" className="text-xs font-semibold text-fg">
          攻守シミュレーション
          <span className="ml-2 font-normal text-fg-muted">イベント順に両者のHPを追跡</span>
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-fg-muted">
          {result.steps.length}ステップ
        </span>
      </div>

      <SequenceResultPanel
        seqResult={result}
        attackerName={attackerName}
        defenderName={defenderName}
      />
    </section>
  )
}
