/**
 * 固定化イベント（`source: 'pinned'`）が由来の自動項目から引き継ぐタイミング。
 * `trailing` は既存ターンを超えた分のターン末項目（時系列末尾へ置かれたもの）。
 */
export type PinnedTiming = 'start' | 'perAttack' | 'turnEnd' | 'trailing'

/** ターン境界計算に必要な最小のイベント形 */
export interface TurnEventLike {
  id: string
  kind: string
  usages?: number
  /** incoming の技が未選択なら null。攻撃後の効果を保留する。 */
  moveName?: string | null
  /**
   * 固定化イベントのメタ情報（固定化元の自動項目の適用ターン・order・タイミング）。
   * 部分固定化後に残った常時効果のターン末項目を、固定化行と `order` どおりに
   * 交互配置するために使う（`assignTurnEndItems`）。手動イベントには無い。
   */
  pinnedTurn?: number
  pinnedOrder?: number
  pinnedTiming?: PinnedTiming
}

export interface TurnRange {
  eventId: string
  /** このイベントが属する最初のターン（0 = 開始時、最初のターン開始イベントより前） */
  startTurn: number
  /** このイベントが属する最後のターン（attack は usages 分だけ連続する） */
  endTurn: number
  /** このイベントがターンを開始するか（attack / setupTurn） */
  startsTurn: boolean
}

export function isTurnStartKind(kind: string): boolean {
  return kind === 'attack' || kind === 'setupTurn' || kind === 'substitute'
}

/**
 * 各イベントのターン範囲を計算する。
 * attack(usages=3) が最初にあれば startTurn=1, endTurn=3。続く incoming は 3/3。
 * その後の setupTurn は 4/4。先頭の defenderConst などは 0/0。
 */
export function computeTurnRanges(events: TurnEventLike[]): TurnRange[] {
  let turn = 0
  const out: TurnRange[] = []
  for (const ev of events) {
    if (ev.kind === 'attack') {
      const n = Math.max(1, ev.usages ?? 1)
      const startTurn = turn + 1
      turn += n
      out.push({ eventId: ev.id, startTurn, endTurn: turn, startsTurn: true })
    } else if (isTurnStartKind(ev.kind)) {
      // みがわりは補助技ターンと同じく 1 ターンを開始する
      turn += 1
      out.push({ eventId: ev.id, startTurn: turn, endTurn: turn, startsTurn: true })
    } else {
      out.push({ eventId: ev.id, startTurn: turn, endTurn: turn, startsTurn: false })
    }
  }
  return out
}

/** 時系列の総ターン数（ターン開始イベントの合計。attack は usages 分） */
export function countTurns(events: TurnEventLike[]): number {
  const ranges = computeTurnRanges(events)
  return ranges.length === 0 ? 0 : ranges[ranges.length - 1].endTurn
}
