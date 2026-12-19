import type { BattleSequenceResult, DmgDist } from './types'

/** DmgDist を (ダメージ, 確率) のイテレータに正規化 */
export function* iterDist(dmg: DmgDist): Iterable<[number, number]> {
  if (dmg instanceof Map) {
    yield* dmg
  } else {
    const n = dmg.length
    if (n === 0) return
    const p = 1 / n
    for (const r of dmg) yield [r, p]
  }
}

/**
 * `multiHit` イベントを、きのみ等の途中介入がない前提で1使用分の合計ダメージ分布へ畳み込む。
 * （ヒット数加重を含む。旧来の単一 `attack` 表現との等価性検証・表示用）
 */
export function collapseMultiHitDist(
  hits: DmgDist[],
  hitCountDist?: { hits: number; prob: number }[],
): Map<number, number> {
  const out = new Map<number, number>()
  let cur = new Map<number, number>([[0, 1]])
  const moveOut = (m: Map<number, number>, f: number) => {
    if (f <= 0) return
    for (const [k, v] of m) out.set(k, (out.get(k) ?? 0) + v * f)
  }
  if (hitCountDist) {
    const p0 = hitCountDist.reduce((s, h) => s + (h.hits <= 0 ? h.prob : 0), 0)
    moveOut(cur, p0)
    cur = scaleMap(cur, 1 - p0)
  }
  for (let k = 0; k < hits.length; k++) {
    const next = new Map<number, number>()
    for (const [acc, q] of cur) {
      for (const [r, rp] of iterDist(hits[k])) {
        const v = acc + r
        next.set(v, (next.get(v) ?? 0) + q * rp)
      }
    }
    const n = k + 1
    const isLast = k === hits.length - 1
    const pStop = isLast ? 1 : stopRatio(hitCountDist, n)
    moveOut(next, pStop)
    cur = scaleMap(next, 1 - pStop)
  }
  return out
}

export function scaleMap(m: Map<number, number>, f: number): Map<number, number> {
  if (f === 1) return m
  const out = new Map<number, number>()
  if (f <= 0) return out
  for (const [k, v] of m) out.set(k, v * f)
  return out
}

/** n 発当てた時点で終了する条件付き確率 P(n) / P(≥n)（hitCountDist なしなら 0） */
export function stopRatio(
  hitCountDist: { hits: number; prob: number }[] | undefined,
  n: number,
): number {
  if (!hitCountDist) return 0
  const geq = hitCountDist.reduce((s, h) => s + (h.hits >= n ? h.prob : 0), 0)
  if (geq <= 0) return 0
  const exact = hitCountDist.reduce((s, h) => s + (h.hits === n ? h.prob : 0), 0)
  return Math.min(1, exact / geq)
}

/**
 * バトルシーケンス結果から、防御側への累積ダメージ分布を導出する。
 * （総合累積のヒストグラム・撃破率に使用）
 *
 * - 生存マス: ダメージ = defenderMaxHp - 残HP
 * - 撃破マス (koProb): しきい値 defenderMaxHp に集約（オーバーキルの裾は畳む = 簡潔優先）
 *
 * 攻撃側だけが瀕死になった分は、その時点の防御側残HPで集約する。
 */
export function extractDefenderDamageDistribution(
  result: BattleSequenceResult,
  defenderMaxHp: number,
): Map<number, number> {
  const out = new Map<number, number>()
  const last = result.steps[result.steps.length - 1]
  if (last) {
    for (const [hp, p] of last.defenderHpDist) {
      const dmg = defenderMaxHp - hp
      out.set(dmg, (out.get(dmg) ?? 0) + p)
    }
  }
  for (const [hp, p] of result.defenderHpAtAttackerFaint) {
    const dmg = defenderMaxHp - hp
    out.set(dmg, (out.get(dmg) ?? 0) + p)
  }
  if (result.defenderKoProb > 0) {
    out.set(defenderMaxHp, (out.get(defenderMaxHp) ?? 0) + result.defenderKoProb)
  }
  return out
}
