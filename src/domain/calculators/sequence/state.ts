import { makeBerryRuntime, triggerBerry } from './berry'
import { createCodec } from './codec'
import type { SeqStepResult, RunSequenceOptions, SeqEvent, SeqStepSubstituteStats, SeqStepBerryStats } from './types'

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

// ステップごとのみがわり統計（記録後にリセット）
const newSubStats = (): SeqStepSubstituteStats => ({
  upProb: 0, minHp: null, maxHp: null,
  createdProb: 0, failedProb: 0, failedExistingProb: 0, brokenProb: 0, hitProb: 0, bypassedProb: 0,
})
// ステップごとのきのみ統計（記録後にリセット）。初期発動はステップ 0 に計上される
const newBerryStats = (): SeqStepBerryStats => ({ triggerProb: 0, healExpected: 0, rearmProb: 0, cudProb: 0 })

export function newStepStats() {
  return { ruleDamage: undefined as SeqStepResult['ruleDamage'], subA: newSubStats(), subD: newSubStats(), stepA: newBerryStats(), stepD: newBerryStats() }
}

export function createBattleState(
  events: SeqEvent[], attackerMaxHp: number, defenderMaxHp: number, opts: RunSequenceOptions,
) {
  const dBerry = makeBerryRuntime(opts.defenderBerry)
  const aBerry = makeBerryRuntime(opts.attackerBerry)
  const codec = createCodec(events, attackerMaxHp, defenderMaxHp, dBerry.unit, aBerry.unit)
  const stats = newStepStats()
  function triggerD(hp: number, state: number, mass: number) {
    return triggerBerry(dBerry, stats.stepD, defenderMaxHp, hp, state, mass)
  }
  function triggerA(hp: number, state: number, mass: number) {
    return triggerBerry(aBerry, stats.stepA, attackerMaxHp, hp, state, mass)
  }

  /** 攻撃側HPが減少したときだけきのみ判定を通す（回復では発動しない） */
  function afterAttackerHpChange(prev: number, next: number, state: number, mass: number) {
    return next < prev ? triggerA(next, state, mass) : { hp: next, state }
  }

  // 3つの互いに排反な終端バケツ:
  //   koProb    = 防御側のみ瀕死（攻撃側生存）
  //   faintProb = 攻撃側のみ瀕死（防御側生存）
  //   bothFaint = 両者同時瀕死（反動で相手を倒しつつ自分も倒れる Gen9 ケース）
  const outcome = { koProb: 0, faintProb: 0, bothFaint: 0 }
  const defenderHpAtAttackerFaint = new Map<number, number>()
  function recordAttackerFaint(d: number, mass: number) {
    outcome.faintProb += mass
    defenderHpAtAttackerFaint.set(d, (defenderHpAtAttackerFaint.get(d) ?? 0) + mass)
  }

  return {
    attackerMaxHp, defenderMaxHp, codec, stats, outcome, aBerry, dBerry,
    triggerD, triggerA, afterAttackerHpChange, defenderHpAtAttackerFaint, recordAttackerFaint,
  }
}

export type BattleState = ReturnType<typeof createBattleState>
