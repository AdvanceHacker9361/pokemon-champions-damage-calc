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
  damageRule?: { type: string }
  receivedDamage?: number | null
  side?: 'attacker' | 'defender'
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

/** 手動上書きのない反射技と、その使用者が直前に受けた攻撃を対応付ける。 */
export function resolveReflectSources(events: TurnEventLike[]) {
  const sources = new Map<string, TurnEventLike>()
  let last: TurnEventLike | undefined
  for (const ev of events) {
    if (ev.kind === 'setupTurn' || ev.kind === 'substitute') {
      if (last?.kind === 'incoming' ? ev.side !== 'defender' : ev.side !== 'attacker') last = undefined
      continue
    }
    if (ev.kind !== 'attack' && ev.kind !== 'incoming') continue
    const reflect = ev.kind === 'attack' ? ev.damageRule?.type === 'reflect'
      : ['カウンター', 'ミラーコート', 'メタルバースト', 'ほうふく'].includes(ev.moveName ?? '')
    if (reflect && ev.receivedDamage == null && last && last.kind !== ev.kind &&
        (last.kind === 'attack' || last.moveName)) sources.set(ev.id, last)
    last = ev
  }
  return sources
}

/** 自動参照する与ダメの反射技は、参照元の被ダメと同じターンに置く。 */
export function computeTurnRanges(events: TurnEventLike[]): TurnRange[] {
  const sources = resolveReflectSources(events)
  const starts = new Set([...sources.values()].filter(e => e.kind === 'incoming').map(e => e.id))
  let turn = 0
  const out: TurnRange[] = []
  for (const ev of events) {
    if (ev.kind === 'attack' && !sources.has(ev.id)) {
      const n = Math.max(1, ev.usages ?? 1)
      const startTurn = turn + 1
      turn += n
      out.push({ eventId: ev.id, startTurn, endTurn: turn, startsTurn: true })
    } else if (starts.has(ev.id) || (isTurnStartKind(ev.kind) && !sources.has(ev.id))) {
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
