import type { TurnEventLike } from '@/domain/models/PassiveEffect'
import type { AutoEventItem, PassiveSchedule } from './types'

const NO_ORDER = Number.POSITIVE_INFINITY

/** 固定化行のタイミングの同一ターン内での前後（開始時 → 攻撃ごと → ターン末） */
function pinnedTimingRank(timing: TurnEventLike['pinnedTiming']): number {
  if (timing === 'start') return 0
  if (timing === 'perAttack') return 1
  return 2 // turnEnd / trailing
}

/**
 * ターン末項目 `item` を、イベント `ev` の後ろへ置けるか。
 * 通常イベント（固定化メタ情報なし）は常に可。固定化行は
 * (適用ターン, タイミング, order) が項目以下のときだけ可（＝本来その項目より前に適用されるもの）。
 */
function canFollow(ev: TurnEventLike, item: AutoEventItem): boolean {
  if (ev.pinnedTiming === undefined) return true
  const evTurn = ev.pinnedTurn ?? item.turn
  if (evTurn !== item.turn) return evTurn < item.turn
  const rank = pinnedTimingRank(ev.pinnedTiming)
  if (rank !== 2) return rank < 2
  return (ev.pinnedOrder ?? Number.NEGATIVE_INFINITY) <= (item.order ?? NO_ORDER)
}

/**
 * 1 ターン分のターン末項目を、そのターンのイベントへ割り当てる純粋関数。
 *
 * 項目は order 昇順（同 order は入力順）に並べ、各項目を `turnEvents` のうち
 *   - 通常イベント（本来の所有者。order −∞ 扱い。固定化された開始時/攻撃ごと行も同様）
 *   - 固定化ターン末行で `pinnedOrder <= item.order` のもの
 * の**最後**の直後へ置く。固定化行が無ければ全項目がターン最後のイベント（従来の所有者）へ付く。
 *
 * @param turnEvents そのターンを含むイベント（時系列順）
 * @param items      そのターンのターン末項目
 * @returns イベント id → その直後に適用する項目（order 昇順）
 */
export function assignTurnEndItems(
  turnEvents: TurnEventLike[],
  items: AutoEventItem[],
): Map<string, AutoEventItem[]> {
  const out = new Map<string, AutoEventItem[]>()
  if (turnEvents.length === 0 || items.length === 0) return out
  const sorted = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => ((a.item.order ?? NO_ORDER) - (b.item.order ?? NO_ORDER)) || (a.index - b.index))
  for (const { item } of sorted) {
    let target = turnEvents[0]
    for (const ev of turnEvents) {
      if (canFollow(ev, item)) target = ev
    }
    const list = out.get(target.id)
    if (list) list.push(item)
    else out.set(target.id, [item])
  }
  return out
}

/**
 * イベントの直後に適用するターン末項目。`turn` を渡すとそのターンの分だけに絞る
 * （attack の usage ごとに割り込む用）。
 */
export function turnEndItemsAfter(
  schedule: Pick<PassiveSchedule, 'turnEndByEventId'>,
  eventId: string,
  turn?: number,
): AutoEventItem[] {
  const items = schedule.turnEndByEventId[eventId] ?? []
  return turn === undefined ? items : items.filter(i => i.turn === turn)
}
