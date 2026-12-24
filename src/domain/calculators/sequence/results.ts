import type { BattleSequenceResult, BerrySummarySide, SeqStepResult, SeqStepSubstituteStats } from './types'
import { newStepStats, type BattleState } from './state'

/** 身代わりが残っているマスを統計へ加える */
function recordSubUp(stats: SeqStepSubstituteStats, hp: number, p: number): void {
  stats.upProb += p
  stats.minHp = stats.minHp === null ? hp : Math.min(stats.minHp, hp)
  stats.maxHp = stats.maxHp === null ? hp : Math.max(stats.maxHp, hp)
}

export function createResults(state: BattleState) {
  const { dBerry, aBerry, defenderHpAtAttackerFaint } = state
  const { dec, hasSubstitute } = state.codec
  const totalD: BerrySummarySide = { expectedTriggers: 0, healExpected: 0 }
  const totalA: BerrySummarySide = { expectedTriggers: 0, healExpected: 0 }
  const steps: SeqStepResult[] = []

  function recordStep(joint: Map<number, number>, label: string) {
    const { koProb, faintProb, bothFaint } = state.outcome
    const { stepA, stepD, subA, subD } = state.stats
    // ステップ後の周辺分布を記録（きのみ状態は集約）
    const aDist = new Map<number, number>()
    const dDist = new Map<number, number>()
    let bothAlive = 0
    for (const [key, p] of joint) {
      const { a, d, dSub, aSub } = dec(key)
      aDist.set(a, (aDist.get(a) ?? 0) + p)
      dDist.set(d, (dDist.get(d) ?? 0) + p)
      bothAlive += p
      if (hasSubstitute) {
        if (dSub > 0) recordSubUp(subD, dSub, p)
        if (aSub > 0) recordSubUp(subA, aSub, p)
      }
    }
    const step: SeqStepResult = {
      label,
      attackerHpDist: aDist,
      defenderHpDist: dDist,
      // 表示用: 両者瀕死は撃破・瀕死の両方にカウント
      koProb: Math.min(1, koProb + bothFaint),
      faintProb: Math.min(1, faintProb + bothFaint),
      bothAliveProb: bothAlive,
    }
    if (dBerry.active || aBerry.active) {
      step.berry = { defender: stepD, attacker: stepA }
      totalD.expectedTriggers += stepD.triggerProb
      totalD.healExpected += stepD.healExpected
      totalA.expectedTriggers += stepA.triggerProb
      totalA.healExpected += stepA.healExpected
    }
    if (hasSubstitute) {
      step.substitute = { defender: subD, attacker: subA }
    }
    if (state.stats.ruleDamage) step.ruleDamage = state.stats.ruleDamage
    steps.push(step)
    Object.assign(state.stats, newStepStats())
  }

  function finish(joint: Map<number, number>): BattleSequenceResult {
    const { koProb, faintProb, bothFaint } = state.outcome
    let bothAlive = 0
    for (const p of joint.values()) bothAlive += p

    const attackerFaintProb = faintProb + bothFaint
    const result: BattleSequenceResult = {
      steps,
      defenderHpAtAttackerFaint,
      defenderKoProb: Math.min(1, koProb + bothFaint),
      attackerFaintProb: Math.min(1, attackerFaintProb),
      bothFaintProb: Math.min(1, bothFaint),
      attackerSurviveProb: Math.min(1, 1 - attackerFaintProb),
      bothAliveProb: bothAlive,
    }
    if (dBerry.active || aBerry.active) {
      result.berrySummary = {
        ...(dBerry.active ? { defender: totalD } : {}),
        ...(aBerry.active ? { attacker: totalA } : {}),
      }
    }
    return result
  }

  return { recordStep, finish }
}
