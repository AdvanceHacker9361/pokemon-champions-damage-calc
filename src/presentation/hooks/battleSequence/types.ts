import type { DamageRule } from '@/domain/calculators/FixedDamage'
import type {
  SeqEvent,
  BattleSequenceResult,
  SeqStepSubstituteStats,
} from '@/domain/calculators/BattleSequenceCalc'
import type { PassiveSchedule } from '@/domain/calculators/PassiveEffectExpansion'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'

export interface ResolvedEvent {
  event: ProgressionEvent
  label: string
  /** このイベントが解決できなかった理由 */
  error?: string
  /** 常時効果から自動展開された行（ユーザーが並べ替え・削除できない） */
  auto?: true
  /** 自動行の適用ターン（0 = 開始時） */
  turn?: number
  /** きょけんとつげき後の状態により、このイベントのダメージが自動で2倍になったか */
  glaiveRushDoubled?: boolean
  /** 被ダメ技の発数・吸収・反動の表示 */
  incomingEffects?: string
  rule?: DamageRule
  ruleText?: string
  ruleHint?: string
  missingSource?: boolean
}

/** タイムラインに描画するきのみ発動の読み取り専用行（1ステップ・片側ぶん） */
export interface BerryGhostItem {
  side: 'attacker' | 'defender'
  /** 発動したステップのラベル（usages 展開・自動行のラベルを含む） */
  stepLabel: string
  /** そのステップの SeqEvent 種別（multiHit なら連続技の途中で発動しうる） */
  stepKind: SeqEvent['kind']
  /** このステップ中に発動した確率（はんすう再回復を含む） */
  triggerProb: number
  /** triggerProb のうち、はんすうのターン末再回復による分 */
  cudProb: number
  /** 期待回復量 */
  healExpected: number
  /** このステップで再装填（しゅうかく / リサイクル）された確率 */
  rearmProb: number
  /** 設定上の回復量 */
  amount: number
  cudChew: boolean
}

/** タイムラインに描画するみがわりの読み取り専用行（1ステップ・片側ぶん） */
export interface SubstituteGhostItem {
  side: 'attacker' | 'defender'
  stepLabel: string
  stepKind: SeqEvent['kind']
  /** エンジンのステップ統計そのまま（確率は分布全体に対する質量） */
  stats: SeqStepSubstituteStats
  /** 貫通理由（このステップの攻撃が貫通しうる場合のみ。例: 'すじがねいり' / '音技'） */
  bypassReason?: string
}

/** 先頭（開始時の常時効果）に属するステップのきのみ行のキー */
export const BERRY_ROWS_START_KEY = '__start__'
/** 末尾（追加ターンの常時効果）に属するステップのきのみ行のキー */
export const BERRY_ROWS_TRAILING_KEY = '__trailing__'

export interface BattleSequenceComputed {
  /** シーケンス出力（生存率・各ステップHP）を表示すべきか */
  showSequence: boolean
  attackerMaxHp: number
  defenderMaxHp: number
  resolved: ResolvedEvent[]
  result: BattleSequenceResult | null
  /**
   * 各与ダメを急所率で混合したうえで同じ時系列を再実行した結果。
   * 通常パスと分布が変わりえない構成（急所混合が不要）のときは `result` と同一参照。
   * `result` が null のときは null。
   */
  critResult: BattleSequenceResult | null
  /**
   * 常時効果の展開スケジュール（V3.18.0）。UI は start / afterEvent / trailing を
   * ゴースト行の描画に使う（`PassiveEffectExpansion.ts` 参照）。
   */
  passiveSchedule: PassiveSchedule
  /**
   * きのみ発動の行（`result` のステップ統計から導出）。キーは発動ステップが属する
   * progression event の id（開始時の自動行は `BERRY_ROWS_START_KEY`、末尾は `BERRY_ROWS_TRAILING_KEY`）。
   */
  berryRowsByEventId: Record<string, BerryGhostItem[]>
  /** きのみの全体統計（`result.berrySummary`） */
  berrySummary: BattleSequenceResult['berrySummary']
  /**
   * みがわりの行（`result` のステップ統計から導出。キーは `berryRowsByEventId` と同じ）。
   * 時系列に みがわり イベントが無ければ空。
   */
  substituteRowsByEventId: Record<string, SubstituteGhostItem[]>
}
