import { describeRuleSteps } from './battleSequence/ruleDisplay'
import { useMemo } from 'react'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useFieldStore } from '@/presentation/store/fieldStore'
import { useProgressionStore, hasSequenceImpact } from '@/presentation/store/progressionStore'
import { runBattleSequence } from '@/domain/calculators/BattleSequenceCalc'
import { needsCritPass } from '@/presentation/hooks/expandAttackEvent'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { toBerryOption } from '@/presentation/hooks/berryOption'
import { makeIsContactAttack } from '@/presentation/hooks/isContactAttack'
import { makeIsSheerForceAttack } from '@/presentation/hooks/isSheerForceAttack'
import { impliedPassivesFromStores } from '@/presentation/hooks/useEffectivePassiveEffects'
import { mergePassiveEffects } from '@/domain/calculators/ImpliedPassiveEffects'
import { buildPassiveSchedule, type PassiveSchedule } from '@/domain/calculators/PassiveEffectExpansion'
import { buildSequenceEvents } from '@/presentation/hooks/battleSequence/buildSequenceEvents'
import { buildBerryRows, buildSubstituteRows } from '@/presentation/hooks/battleSequence/ghostRows'
import type { BattleSequenceComputed } from '@/presentation/hooks/battleSequence/types'

export type {
  ResolvedEvent, BerryGhostItem, SubstituteGhostItem, BattleSequenceComputed,
} from '@/presentation/hooks/battleSequence/types'
export { BERRY_ROWS_START_KEY, BERRY_ROWS_TRAILING_KEY } from '@/presentation/hooks/battleSequence/types'

const EMPTY_SCHEDULE: PassiveSchedule = {
  start: [], afterEvent: {}, trailing: [],
  turnEnd: {}, turnEndOwner: {}, turnEndByEventId: {}, perAttackByTurn: {}, perAttackByEventId: {},
  totalTurns: 0,
}

export function useBattleSequence(): BattleSequenceComputed {
  const attacker = useAttackerStore()
  const defender = useDefenderStore()
  const field = useFieldStore()
  const events = useProgressionStore(s => s.events)
  const defenderBerryCfg = useProgressionStore(s => s.defenderBerry)
  const attackerBerryCfg = useProgressionStore(s => s.attackerBerry)
  const attackerStartHp = useProgressionStore(s => s.attackerStartHp)
  const defenderStartHp = useProgressionStore(s => s.defenderStartHp)
  const passiveEffects = useProgressionStore(s => s.passiveEffects)

  return useMemo(() => {
    const attackerMaxHp = attacker.baseStats.hp > 0
      ? calculateHP(attacker.baseStats.hp, attacker.sp.hp) : 0
    const defenderMaxHp = defender.baseStats.hp > 0
      ? calculateHP(defender.baseStats.hp, defender.sp.hp) : 0

    // 手動の常時効果 + パネル状態（持ち物・状態異常・特性）からの導出効果。
    // メガシンカイベントがあってもライブストアの値で導出する（既知の簡略化）
    const effectivePassives = mergePassiveEffects(
      passiveEffects,
      impliedPassivesFromStores(attacker, defender),
    )

    const showSequence = hasSequenceImpact({
      events, attackerStartHp, passiveEffects: effectivePassives, attackerBerry: attackerBerryCfg,
    })
    // 防御側だけの常時効果は攻守シミュレーションを表示しないが、総合累積には反映するため
    // 計算自体は実行する（useAccumulatedDamage が result を再利用する）
    // きのみ設定時も同様に計算する（時系列にきのみ発動行を出すため。showSequence は変えない）
    const hasBerry = defenderBerryCfg.amount > 0 || attackerBerryCfg.amount > 0
    // 防御側のみがわりだけの構成も、時系列のみがわり行のために計算する（showSequence は変えない）
    const hasSubstitute = events.some(ev => ev.kind === 'substitute')
    const shouldCompute = events.some(e => e.kind === 'attack' && e.damageRule) || showSequence || effectivePassives.length > 0 || hasBerry || hasSubstitute

    if (!shouldCompute || !attacker.pokemonId || !defender.pokemonId) {
      return {
        showSequence: false, attackerMaxHp, defenderMaxHp,
        resolved: [], result: null, critResult: null, passiveSchedule: EMPTY_SCHEDULE,
        berryRowsByEventId: {}, berrySummary: undefined, substituteRowsByEventId: {},
      }
    }

    // 常時効果の展開スケジュール（ターン境界は events の attack usages / setupTurn で決まる）
    const passiveSchedule = buildPassiveSchedule(events, effectivePassives, {
      attackerMaxHp,
      defenderMaxHp,
      attackerTypes: attacker.types,
      defenderTypes: defender.types,
      // ゴツゴツメット等の接触限定効果は、そのイベントの技が接触技のときだけ展開する
      isContactAttack: makeIsContactAttack(events),
      // ちからずく対象の技では いのちのたま の反動を展開しない
      isSheerForceAttack: makeIsSheerForceAttack(events, attacker.effectiveAbility, defender.effectiveAbility),
    })

    const battleField = {
      weather: field.weather,
      terrain: field.terrain,
      isReflect: field.isReflect,
      isLightScreen: field.isLightScreen,
      isAuroraVeil: field.isAuroraVeil,
      isTrickRoom: field.isTrickRoom,
      isAttackerTailwind: field.isAttackerTailwind,
      isDefenderTailwind: field.isDefenderTailwind,
      isGravity: field.isGravity,
    }

    const {
      seqEvents, critSeqEvents, labels, stepEventIds, stepBypassReasons, resolved,
    } = buildSequenceEvents({
      events, attacker, defender, field: battleField, passiveSchedule, attackerMaxHp, defenderMaxHp,
    })

    if (seqEvents.length === 0 || attackerMaxHp === 0 || defenderMaxHp === 0) {
      return {
        showSequence, attackerMaxHp, defenderMaxHp, resolved,
        result: null, critResult: null, passiveSchedule,
        berryRowsByEventId: {}, berrySummary: undefined, substituteRowsByEventId: {},
      }
    }

    // オボン/混乱実: HP≤しきい値 で1回限り自動発動（はんすう・しゅうかく対応）。両側独立。
    const runOpts = {
      attackerStartHp: attackerStartHp ?? undefined,
      defenderStartHp: defenderStartHp ?? undefined,
      defenderBerry: toBerryOption(defenderBerryCfg, defenderMaxHp),
      attackerBerry: toBerryOption(attackerBerryCfg, attackerMaxHp),
    }
    const result = runBattleSequence(seqEvents, attackerMaxHp, defenderMaxHp, { ...runOpts, labels })
    // 急所混合で分布が変わりうるときだけ2回目を実行（変わらないなら同一参照でよい）
    const critResult = needsCritPass(events)
      ? runBattleSequence(critSeqEvents, attackerMaxHp, defenderMaxHp, runOpts)
      : result

    describeRuleSteps(resolved, stepEventIds, result)
    const berryRowsByEventId = buildBerryRows(result, stepEventIds, seqEvents, defenderBerryCfg, attackerBerryCfg)
    const substituteRowsByEventId = buildSubstituteRows(result, stepEventIds, seqEvents, stepBypassReasons)

    return {
      showSequence, attackerMaxHp, defenderMaxHp, resolved, result, critResult, passiveSchedule,
      berryRowsByEventId, berrySummary: result.berrySummary, substituteRowsByEventId,
    }
  }, [
    events, passiveEffects,
    defenderBerryCfg, attackerBerryCfg,
    attackerStartHp, defenderStartHp,
    attacker, defender, field,
  ])
}
