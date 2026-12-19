import { DamageProgressionPanel } from './DamageProgressionPanel'
import { DamageSequenceSummary } from './DamageSequenceSummary'

/**
 * 「ダメージ進行」統合セクション。
 * 累積（防御側の積み上げ・撃破率）とシーケンス（攻守HP・被ダメ・痛み分け）を
 * 単一のイベント時系列モデルで扱う統合パネルと、その下に詳細シミュレーション表を並べる。
 * `id="damage-progression"` は上部サマリーバーからのスクロールジャンプ先。
 */
export function DamageProgressionSection({ defenderMaxHp }: { defenderMaxHp: number }) {
  return (
    <div id="damage-progression" className="scroll-mt-14 space-y-2">
      <div className="px-1">
        <h2 className="whitespace-nowrap text-sm font-bold text-fg">ダメージ進行</h2>
      </div>
      <DamageProgressionPanel defenderMaxHp={defenderMaxHp} />
      <DamageSequenceSummary />
    </div>
  )
}
