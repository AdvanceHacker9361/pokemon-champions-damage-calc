import type {
  SeqEvent,
  BattleSequenceResult,
  SeqStepSubstituteStats,
} from '@/domain/calculators/BattleSequenceCalc'
import { resolveSubstituteBypass } from '@/domain/calculators/SubstituteBypass'
import type { BerryConfig } from '@/presentation/store/progressionStore'
import {
  BERRY_ROWS_TRAILING_KEY,
  type BerryGhostItem,
  type SubstituteGhostItem,
} from './types'

/** 表示対象とする最小確率（0.05%） */
export const BERRY_ROW_EPS = 0.0005

export const SUBSTITUTE_ROW_EPS = 0.0005

/** そのステップでみがわりに関する出来事（作成/失敗・被弾・破壊・貫通）があったか */
export function hasSubstituteActivity(s: SeqStepSubstituteStats): boolean {
  return s.createdProb > SUBSTITUTE_ROW_EPS || s.failedProb > SUBSTITUTE_ROW_EPS
    || s.hitProb > SUBSTITUTE_ROW_EPS || s.brokenProb > SUBSTITUTE_ROW_EPS
    || s.bypassedProb > SUBSTITUTE_ROW_EPS
}

/** 攻撃側の特性が みがわり貫通 特性ならその名前（表示用）。それ以外は '特性' */
export function attackerBypassAbilityName(ability: string): string {
  return resolveSubstituteBypass({ attackerAbility: ability, move: { flags: {} } }).bypass ? ability : '特性'
}

/** きのみ発動行: ステップ統計 → 発動ステップが属するイベントの直後 */
export function buildBerryRows(
  result: BattleSequenceResult,
  stepEventIds: readonly string[],
  seqEvents: readonly SeqEvent[],
  defenderBerryCfg: BerryConfig,
  attackerBerryCfg: BerryConfig,
): Record<string, BerryGhostItem[]> {
  const berryRowsByEventId: Record<string, BerryGhostItem[]> = {}
  result.steps.forEach((step, i) => {
    if (!step.berry) return
    const sides = [
      ['defender', step.berry.defender, defenderBerryCfg],
      ['attacker', step.berry.attacker, attackerBerryCfg],
    ] as const
    for (const [side, stats, cfg] of sides) {
      if (cfg.amount <= 0) continue
      if (stats.triggerProb <= BERRY_ROW_EPS && stats.rearmProb <= BERRY_ROW_EPS) continue
      const key = stepEventIds[i] ?? BERRY_ROWS_TRAILING_KEY
      ;(berryRowsByEventId[key] ??= []).push({
        side,
        stepLabel: step.label,
        stepKind: seqEvents[i].kind,
        triggerProb: stats.triggerProb,
        cudProb: stats.cudProb,
        healExpected: stats.healExpected,
        rearmProb: stats.rearmProb,
        amount: cfg.amount,
        cudChew: cfg.cudChew,
      })
    }
  })
  return berryRowsByEventId
}

/** みがわり行: 作成/失敗・身代わりが受けた・貫通 のあったステップ → 属するイベントの直後 */
export function buildSubstituteRows(
  result: BattleSequenceResult,
  stepEventIds: readonly string[],
  seqEvents: readonly SeqEvent[],
  stepBypassReasons: ReadonlyMap<number, string>,
): Record<string, SubstituteGhostItem[]> {
  const substituteRowsByEventId: Record<string, SubstituteGhostItem[]> = {}
  result.steps.forEach((step, i) => {
    if (!step.substitute) return
    const sides = [
      ['defender', step.substitute.defender],
      ['attacker', step.substitute.attacker],
    ] as const
    for (const [side, stats] of sides) {
      if (!hasSubstituteActivity(stats)) continue
      const key = stepEventIds[i] ?? BERRY_ROWS_TRAILING_KEY
      const reason = stats.bypassedProb > SUBSTITUTE_ROW_EPS ? stepBypassReasons.get(i) : undefined
      ;(substituteRowsByEventId[key] ??= []).push({
        side,
        stepLabel: step.label,
        stepKind: seqEvents[i].kind,
        stats,
        ...(reason ? { bypassReason: reason } : {}),
      })
    }
  })
  return substituteRowsByEventId
}
