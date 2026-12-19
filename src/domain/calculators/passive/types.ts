import type { TypeName } from '@/domain/models/Pokemon'
import type { PassiveKind, PassiveOrigin, PassiveSide, PassiveTiming } from '@/domain/models/PassiveEffect'

/** 自動展開された 1 適用分 */
export interface AutoEventItem {
  /** 適用ターン（start は 0、trailing は totalTurns 超のターン番号） */
  turn: number
  /** 効果を受ける側（leechSeed では被ダメ側） */
  side: PassiveSide
  kind: PassiveKind
  /** 表示ラベル（常時効果のラベルそのまま） */
  label: string
  /** 実量（正の整数） */
  amount: number
  /** 由来の PassiveEffect.id */
  effectId: string
  /** 由来のタイミング（UI のバッジ表示用） */
  timing: PassiveTiming
  /** パネル状態から導出された効果の由来（手動効果は undefined）。固定化の対象外 */
  origin?: PassiveOrigin
  /**
   * 由来の常時効果の `order`（同一ターン末の適用順）。`buildPassiveSchedule` は常に設定する。
   * 未設定（手組みの項目）は最後尾扱い。
   */
  order?: number
}

/**
 * 常時効果の展開結果。
 *
 * UI（ゴースト行の描画）は `start` / `afterEvent` / `trailing` だけを見ればよい。
 * `afterEvent[eventId]` はそのイベントの処理中〜直後に適用される全項目を
 * **フックの適用順そのまま** に並べた集約リスト（usages 分の perAttack とターン末を交互に含む）。
 *
 * フック（SeqEvent への変換）は、usages 単位で割り込む必要があるため
 * `perAttackByTurn` / `perAttackByEventId` / `turnEndByEventId` を使う。
 * `afterEvent` はその集約ビューなので、**両方を適用すると二重適用になる**。
 *
 * ターン末項目の配置（V3.18.x）: 各項目は `assignTurnEndItems` により、そのターンのイベントのうち
 * 「通常イベント」または「order が自分以下の固定化ターン末イベント」の最後の直後へ置かれる。
 * 部分固定化後も、残った常時効果のターン末項目は固定化行と `order` どおりに交互配置される。
 */
export interface PassiveSchedule {
  /** 時系列の先頭で適用（start タイミング） */
  start: AutoEventItem[]
  /** UI 表示用: イベント id → そのイベントに紐づく自動項目（適用順） */
  afterEvent: Record<string, AutoEventItem[]>
  /** 既存ターンを超えた分のターン末項目（時系列の末尾に追加） */
  trailing: AutoEventItem[]
  /** ターン番号 → そのターン末に適用する項目（order 昇順） */
  turnEnd: Record<number, AutoEventItem[]>
  /**
   * ターン番号 → そのターンを含む最後のイベント id（無い＝trailing 側）。
   * 後方互換のために残している。固定化行があるターンでは実際の配置と一致しないため、
   * 適用位置は `turnEndByEventId` を使うこと。
   */
  turnEndOwner: Record<number, string>
  /**
   * イベント id → その直後に適用するターン末項目（order 昇順）。
   * attack（usages≥2）は複数ターンの項目を持ちうるので、usage ごとに `item.turn` で絞り込む。
   */
  turnEndByEventId: Record<string, AutoEventItem[]>
  /** ターン番号 → 攻撃側 perAttack 項目（その attack usage 直後・ターン末より前） */
  perAttackByTurn: Record<number, AutoEventItem[]>
  /** incoming イベント id → 防御側 perAttack 項目（その被ダメ直後） */
  perAttackByEventId: Record<string, AutoEventItem[]>
  /** 時系列の総ターン数（trailing を含まない） */
  totalTurns: number
}

export interface PassiveExpansionContext {
  attackerMaxHp: number
  defenderMaxHp: number
  attackerTypes: TypeName[]
  defenderTypes: TypeName[]
  /**
   * そのイベントの技が接触技かを返す（ゴツゴツメット等 `requiresContact` の判定用）。
   * 攻撃側 perAttack は attack イベント、防御側 perAttack は incoming イベントの技を見る。
   * 未指定・技が特定できない場合は従来どおり適用する（`true` 扱い）。
   */
  isContactAttack?: (eventId: string) => boolean
  /**
   * そのイベントの技が「ちからずく の対象（追加効果あり）かつ使用者の特性が ちからずく」かを返す
   * （いのちのたま等 `suppressedBySheerForce` の判定用）。攻撃側 perAttack は attack イベント、
   * 防御側 perAttack は incoming イベントを見る。未指定なら従来どおり適用する。
   */
  isSheerForceAttack?: (eventId: string) => boolean
}
