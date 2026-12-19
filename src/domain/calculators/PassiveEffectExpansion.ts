/**
 * 常時効果（PassiveEffect）の時系列展開（V3.18.0）
 *
 * 「ダメージ進行」の常時効果カタログ（定数ダメ／回復タブ）を、イベント時系列上の
 * 自動イベント（AutoEventItem）へ展開する純粋ロジック。React / ストアには依存しない。
 *
 * 展開規則（`plan.md` V3.18.0 / `PassiveEffect.ts` の契約）:
 *   - `start`     : 時系列の先頭で count 回（'all' は 1 回扱い）
 *   - `turnEnd`   : startTurn 以降の各ターン末に 1 回ずつ。count がターン数を超える分は
 *                   末尾に追加ターン（trailing）として続ける。'all' は既存ターン分のみ
 *   - `perAttack` : 攻撃側 = attack の各 usage 直後 / 防御側 = incoming の直後に 1 回ずつ
 *   - 同一ターン末の適用順は `order` 昇順 → 同 order は配列の並び順
 *
 * ターン境界は `computeTurnRanges`（attack は usages 分、setupTurn は 1 ターン）に従う。
 */

import type { TypeName } from '@/domain/models/Pokemon'
import {
  computeTurnRanges, findPassivePreset, resolvePassiveAmount,
  type PassiveEffect, type PassiveSide, type TurnEventLike, type TurnRange,
} from '@/domain/models/PassiveEffect'
import type { AutoEventItem, PassiveExpansionContext, PassiveSchedule } from './passive/types'
import { assignTurnEndItems, turnEndItemsAfter } from './passive/turnEnd'

export type { AutoEventItem, PassiveExpansionContext, PassiveSchedule } from './passive/types'
export { assignTurnEndItems, turnEndItemsAfter }
export { autoItemLabel, autoItemName, autoItemToSeqEvent } from './passive/autoEvent'

/** count が既存ターンを超えたときに末尾へ追加するターン数の上限（暴走防止） */
export const MAX_TRAILING_TURNS = 20

function targetOf(side: PassiveSide, ctx: PassiveExpansionContext): { maxHp: number; types: TypeName[] } {
  return side === 'attacker'
    ? { maxHp: ctx.attackerMaxHp, types: ctx.attackerTypes }
    : { maxHp: ctx.defenderMaxHp, types: ctx.defenderTypes }
}

function makeItem(
  eff: PassiveEffect,
  turn: number,
  applicationIndex: number,
  ctx: PassiveExpansionContext,
): AutoEventItem {
  const target = targetOf(eff.side, ctx)
  const amount = resolvePassiveAmount(eff.amount, {
    targetMaxHp: target.maxHp,
    targetTypes: target.types,
    // もうどくは効果ごとに適用回数 k（1 始まり）を数える
    toxicCounter: applicationIndex + 1,
  })
  return {
    turn,
    side: eff.side,
    kind: eff.kind,
    label: eff.label,
    amount,
    effectId: eff.id,
    timing: eff.timing,
    order: eff.order,
    ...(eff.origin !== undefined ? { origin: eff.origin } : {}),
  }
}

/** perAttack 項目をそのイベントで展開しないか（接触限定・ちからずく） */
function isPerAttackSuppressed(
  eff: PassiveEffect,
  eventId: string,
  ctx: PassiveExpansionContext,
): boolean {
  if (eff.presetKey === undefined) return false
  const preset = findPassivePreset(eff.presetKey)
  if (preset?.requiresContact === true && ctx.isContactAttack?.(eventId) === false) return true
  return preset?.suppressedBySheerForce === true && ctx.isSheerForceAttack?.(eventId) === true
}

/** count を数値へ正規化（'all' は Infinity、start では 1 回扱い） */
function countLimit(eff: PassiveEffect): number {
  if (eff.count === 'all') return eff.timing === 'start' ? 1 : Infinity
  return Math.max(0, Math.floor(eff.count))
}

function push<K extends string | number>(map: Record<K, AutoEventItem[]>, key: K, item: AutoEventItem): void {
  const list = map[key]
  if (list) list.push(item)
  else map[key] = [item]
}

/**
 * 常時効果を時系列へ展開したスケジュールを構築する。
 *
 * @param events ターン境界の判定に使うイベント列（id / kind / usages のみ参照）
 * @param effects 常時効果（配列順が同 order 内の適用順）
 */
export function buildPassiveSchedule(
  events: TurnEventLike[],
  effects: PassiveEffect[],
  ctx: PassiveExpansionContext,
): PassiveSchedule {
  const ranges = computeTurnRanges(events)
  const totalTurns = ranges.length === 0 ? 0 : ranges[ranges.length - 1].endTurn

  const schedule: PassiveSchedule = {
    start: [],
    afterEvent: {},
    trailing: [],
    turnEnd: {},
    turnEndOwner: {},
    perAttackByTurn: {},
    perAttackByEventId: {},
    turnEndByEventId: {},
    totalTurns,
  }
  if (effects.length === 0) return schedule

  // 同 order 内は配列順を保つ安定ソート
  const sorted = effects
    .map((eff, index) => ({ eff, index }))
    .sort((a, b) => (a.eff.order - b.eff.order) || (a.index - b.index))

  // --- start ---
  for (const { eff } of sorted) {
    if (eff.timing !== 'start') continue
    const n = countLimit(eff)
    const times = Number.isFinite(n) ? n : 1
    for (let k = 0; k < times; k++) {
      schedule.start.push(makeItem(eff, 0, k, ctx))
    }
  }

  // --- turnEnd（trailing 含む） ---
  for (const { eff } of sorted) {
    if (eff.timing !== 'turnEnd') continue
    const limit = countLimit(eff)
    if (limit <= 0) continue
    const startTurn = Math.max(1, Math.floor(eff.startTurn) || 1)
    // 'all' は既存ターン分のみ。数値 count は不足分を末尾ターンへ延長する
    const lastTurn = Number.isFinite(limit)
      ? Math.min(startTurn + limit - 1, totalTurns + MAX_TRAILING_TURNS)
      : totalTurns
    for (let t = startTurn, k = 0; t <= lastTurn; t++, k++) {
      push(schedule.turnEnd, t, makeItem(eff, t, k, ctx))
    }
  }

  // --- ターン末項目の割り当て（固定化行の order を考慮） ---
  for (let t = 1; t <= totalTurns; t++) {
    const turnEvents: TurnEventLike[] = []
    events.forEach((ev, i) => {
      const r = ranges[i]
      if (r.startTurn <= t && t <= r.endTurn && r.startTurn >= 1) turnEvents.push(ev)
    })
    const owner = turnEvents[turnEvents.length - 1]
    if (owner) schedule.turnEndOwner[t] = owner.id
    const items = schedule.turnEnd[t]
    if (!items || items.length === 0) continue
    for (const [eventId, assigned] of assignTurnEndItems(turnEvents, items)) {
      for (const item of assigned) push(schedule.turnEndByEventId, eventId, item)
    }
  }

  // 同じ id が複数ある場合も従来の find と同じく先頭の範囲を使う。
  const rangeById = new Map<string, TurnRange>()
  for (const range of ranges) {
    if (!rangeById.has(range.eventId)) rangeById.set(range.eventId, range)
  }

  // 攻撃側・防御側ともに、発動した分だけ回数を消費する。
  const perAttackUsed = new Map<string, number>()
  function applyPerAttack(side: PassiveSide, eventId: string, turn: number): void {
    for (const { eff } of sorted) {
      if (eff.timing !== 'perAttack' || eff.side !== side) continue
      if (turn < Math.max(1, eff.startTurn)) continue
      if (isPerAttackSuppressed(eff, eventId, ctx)) continue
      const used = perAttackUsed.get(eff.id) ?? 0
      if (used >= countLimit(eff)) continue
      perAttackUsed.set(eff.id, used + 1)
      const item = makeItem(eff, turn, used, ctx)
      if (side === 'attacker') push(schedule.perAttackByTurn, turn, item)
      else push(schedule.perAttackByEventId, eventId, item)
    }
  }

  for (const ev of events) {
    const range = rangeById.get(ev.id)
    if (!range) continue
    if (ev.kind === 'attack') {
      const usages = Math.max(1, ev.usages ?? 1)
      for (let u = 0; u < usages; u++) {
        applyPerAttack('attacker', ev.id, range.startTurn + u)
      }
    } else if (ev.kind === 'incoming' && ev.moveName !== null) {
      applyPerAttack('defender', ev.id, Math.max(1, range.endTurn))
    }
  }

  // --- UI 集約ビュー（フックの適用順そのまま） ---
  for (const ev of events) {
    const range = rangeById.get(ev.id)
    if (!range) continue
    const bucket: AutoEventItem[] = []
    if (ev.kind === 'attack') {
      const usages = Math.max(1, ev.usages ?? 1)
      for (let u = 0; u < usages; u++) {
        const turn = range.startTurn + u
        bucket.push(...(schedule.perAttackByTurn[turn] ?? []))
        bucket.push(...turnEndItemsAfter(schedule, ev.id, turn))
      }
    } else {
      bucket.push(...(schedule.perAttackByEventId[ev.id] ?? []))
      bucket.push(...(schedule.turnEndByEventId[ev.id] ?? []))
    }
    if (bucket.length > 0) schedule.afterEvent[ev.id] = bucket
  }

  // --- trailing（既存ターンを超えたターン末） ---
  const trailingTurns = Object.keys(schedule.turnEnd)
    .map(Number)
    .filter(t => t > totalTurns)
    .sort((a, b) => a - b)
  for (const t of trailingTurns) {
    schedule.trailing.push(...(schedule.turnEnd[t] ?? []))
  }

  return schedule
}
