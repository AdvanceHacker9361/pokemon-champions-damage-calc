import { calcRecoilDamage } from '@/domain/calculators/RecoilCalc'
import { calcDrainHeal } from '@/domain/calculators/DrainCalc'
import type { DmgDist, SeqEvent } from './types'
import type { LiveSink } from './codec'
import type { BattleState } from './state'
import { iterDist, scaleMap, stopRatio } from './distribution'

export function createHitTransitions(state: BattleState) {
  const { attackerMaxHp, defenderMaxHp, outcome, triggerD, afterAttackerHpChange, recordAttackerFaint } = state
  const { dec, sinkFor } = state.codec
  type HitEvent = Extract<SeqEvent, { kind: 'attack' | 'multiHit' | 'incoming' }>

  /** 攻守共通の1ヒット。身代わりへの実ダメージも吸収・反動の対象になる。 */
  function applyRoll(
    a: number, d: number, dState: number, aState: number, dSub: number, aSub: number,
    mass: number, r: number, ev: HitEvent, sink: LiveSink,
  ): void {
    const incoming = ev.kind === 'incoming'
    const targetSub = incoming ? aSub : dSub
    const hitSub = targetSub > 0 && (!ev.bypassSubstitute || (ev.kind !== 'multiHit' && !!ev.damageRule))
    const dealt = Math.min(r, hitSub ? targetSub : incoming ? a : d)
    if (hitSub) {
      if (incoming) aSub -= dealt
      else dSub -= dealt
      if (dealt === targetSub) {
        const stats = incoming ? state.stats.subA : state.stats.subD
        stats.brokenProb += mass
      }
    }

    const userHp = incoming ? d : a
    const userMax = incoming ? defenderMaxHp : attackerMaxHp
    const heal = ev.drain ? calcDrainHeal(dealt, ev.drain, ev.drainBoosted) : 0
    const recoil = ev.recoil ? calcRecoilDamage(dealt, ev.recoil) : 0
    const sacrifice = ev.kind !== 'multiHit' && ev.damageRule?.type === 'user-hp' && r > 0
    const after = sacrifice ? 0 : Math.min(userMax, userHp + heal) - recoil
    const bodyDamage = hitSub ? 0 : dealt
    const na = incoming ? a - bodyDamage : after
    const nd = incoming ? after : d - bodyDamage

    // 反動を含めた両者のHPを確定してから終端判定。生き残った側のきのみも集計する。
    const td = nd < d ? triggerD(nd, dState, mass) : { hp: nd, state: dState }
    const ta = afterAttackerHpChange(a, na, aState, mass)
    if (td.hp <= 0) {
      if (ta.hp <= 0) outcome.bothFaint += mass
      else outcome.koProb += mass
    } else if (ta.hp <= 0) recordAttackerFaint(td.hp, mass)
    else sink(ta.hp, td.hp, td.state, ta.state, dSub, aSub, mass, ev.trackDamage ? bodyDamage : 0)
  }

  /**
   * 連続技1使用分をヒット単位の連鎖DPで適用する。各ヒットの後にきのみ判定が入るため、
   * ヒット間でオボン等が発動し残りのヒットは回復後のHPに当たる。
   * hitCountDist 指定時は n 発目の後に P(n)/P(≥n) の質量を出力へ移し、残りが次のヒットへ進む。
   */
  function applyMultiHit(
    src: Map<number, number>,
    ev: Extract<HitEvent, { kind: 'multiHit' | 'incoming' }>,
    hits: DmgDist[],
    sink: LiveSink,
  ): void {
    const hcd = ev.hitCountDist
    const flush = (m: Map<number, number>, f: number) => {
      if (f <= 0) return
      for (const [key, q] of m) {
        const st = dec(key)
        sink(st.a, st.d, st.dState, st.aState, st.dSub, st.aSub, q * f, st.received)
      }
    }
    let cur = src
    if (hcd) {
      // 0発（理論上のみ）: そのまま出力
      const p0 = hcd.reduce((s, h) => s + (h.hits <= 0 ? h.prob : 0), 0)
      flush(cur, p0)
      cur = scaleMap(cur, 1 - p0)
    }
    for (let k = 0; k < hits.length && cur.size > 0; k++) {
      const next = new Map<number, number>()
      const addNext = sinkFor(next)
      for (const [key, q] of cur) {
        const st = dec(key)
        for (const [r, rp] of iterDist(hits[k])) {
          applyRoll(st.a, st.d, st.dState, st.aState, st.dSub, st.aSub, q * rp, r, ev, addNext)
        }
      }
      const isLast = k === hits.length - 1
      const pStop = isLast ? 1 : stopRatio(hcd, k + 1)
      flush(next, pStop)
      cur = scaleMap(next, 1 - pStop)
    }
  }

  return { applyRoll, applyMultiHit }
}
