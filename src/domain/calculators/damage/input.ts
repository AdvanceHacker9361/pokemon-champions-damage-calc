import type { RuleContext } from '@/domain/calculators/FixedDamage'
import type { ComputedStats, TypeName, StatusCondition } from '@/domain/models/Pokemon'
import type { MoveData } from '@/domain/models/Move'
import type { BattleField } from '@/domain/models/BattleField'

export interface DamageCalcInput extends RuleContext {
  attackerStats: ComputedStats
  attackerTypes: TypeName[]
  attackerAbility: string
  attackerItem: string | null
  /** でんきだま等、種族限定の持ち物効果判定に使う攻撃側の日本語種族名 */
  attackerName?: string
  attackerStatus: StatusCondition
  attackerAbilityActivated?: boolean
  attackerSupremeOverlordBoost?: number  // 0=なし, 1=×1.1, 2=×1.2
  /** へんげんじざい発動中のタイプ一致補正（true=1.5倍, false=なし）。省略時は true */
  attackerProteanStab?: boolean
  attackerRankModifiers: Record<string, number>
  attackerWeight?: number
  /** じゅうでん状態: 次の電気技の威力2倍 */
  attackerChargeActive?: boolean
  /**
   * もらいびの「ほのお威力アップ状態」（メガシンカ後の引き継ぎ用）。
   * 特性がもらいびでなくても ほのお技の攻撃・特攻を 1.5 倍する。
   * もらいび＋attackerAbilityActivated と同時に立っても重複しない
   */
  attackerFlashFireBoosted?: boolean
  /** メトロノーム: 同じ技の連続使用による威力倍率 */
  attackerMetronomeMultiplier?: number
  /**
   * ランク補正を含まない攻撃側実数値。こだいかっせい/クォークチャージの
   * 「最も高いステータス」判定に使う（ゲーム仕様はランク補正前で判定）。省略時は attackerStats で代用
   */
  attackerRawStats?: ComputedStats
  defenderStats: ComputedStats
  defenderTypes: TypeName[]
  defenderAbility: string
  defenderItem: string | null
  defenderStatus: StatusCondition
  defenderAbilityActivated?: boolean
  defenderProteanType?: TypeName | null
  defenderWeight?: number
  /** うちおとす等による接地状態: true のとき じめん技が ひこうタイプ/ふゆう にも当たる */
  defenderGrounded?: boolean
  /** ランク補正を含まない防御側実数値（attackerRawStats と同様） */
  defenderRawStats?: ComputedStats
  /**
   * きょけんとつげき使用後の防御側: 次に防御側が動くまで、受けるダメージが2倍。
   * Showdown の `onSourceModifyDamage: chainModify(2)` と同じく、
   * 他のすべての補正のあとに最終ダメージへ適用する。
   */
  defenderGlaiveRushVulnerable?: boolean
  move: MoveData
  field: BattleField
  isCritical?: boolean
  /**
   * 連続技・おやこあいの2発目以降では半減実が消費済みとなり発動しないため、
   * 2発目以降の計算にこのフラグを true で渡す。
   */
  skipHalfBerry?: boolean
}
