import type { DamageRule } from '@/domain/calculators/FixedDamage'
import type { MoveInputs } from '@/domain/models/MoveInput'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'
import { executeDamageCalculation, type PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'

type BattleField = Parameters<typeof executeDamageCalculation>[0]['field']

export interface IncomingRollsInput {
  moveName: string
  crit: boolean
  /** 攻撃側が きょけんとつげき 使用後（攻守入替後は「防御側」が攻撃側）か */
  glaiveRushVulnerable: boolean
  /** 現時点の攻撃側（被ダメの受け手） */
  seqAttacker: PokemonBattleState
  /** 現時点の防御側（被ダメ技の使用者） */
  seqDefender: PokemonBattleState
  /** 防御側パネルの技スロットと威力選択（powerOptions の解決用） */
  defenderMoveInputs?: MoveInputs
  defenderMoves: readonly (string | null)[]
  defenderMovePowers: readonly (number | null)[]
  field: BattleField
}

export interface IncomingRolls {
  damageRule?: DamageRule
  blocked?: string
  dmg: number[]
  hits?: number[][]
  hitCountDist?: ReturnType<typeof getVariableMultiHitDist>
}

/** 防御側の技（攻守入替）で攻撃側への被ダメロールを算出 */
export function computeIncomingRolls(input: IncomingRollsInput): IncomingRolls | null {
  const { moveName, crit, glaiveRushVulnerable, seqAttacker, seqDefender, field } = input
  const battleField = { ...field, isAttackerTailwind: field.isDefenderTailwind, isDefenderTailwind: field.isAttackerTailwind }
  const move = MoveRepository.findByName(moveName)
  if (!move || move.category === '変化') return null

  let m = move
  const slot = input.defenderMoves.indexOf(moveName)
  const powerOverride = slot >= 0 ? input.defenderMovePowers[slot] : null
  if (powerOverride !== null && m.powerOptions?.includes(powerOverride)) {
    m = { ...m, power: powerOverride }
  }

  const target = glaiveRushVulnerable ? { ...seqAttacker, glaiveRushVulnerable: true } : seqAttacker
  try {
    const multi = m.multiHit
    if (!multi && m.special !== 'beat-up') {
      const res = executeDamageCalculation({
        attacker: seqDefender, defender: target, move: m, field: battleField,
        isCritical: crit || m.alwaysCrit === true,
      })
      if (res.outcome?.kind === 'noEffect') return { dmg: [0], blocked: res.outcome.reason ?? '効果がない' }
      if (res.outcome?.kind === 'failed' && !res.damageRule) return { dmg: [0], blocked: '失敗（' + res.outcome.reason + '）' }
      return { dmg: Array.from(res.rolls), ...(res.damageRule && { damageRule: res.damageRule }) }
    }

    // 与ダメと同じ初撃補正・段階威力・防御ランク変化を使い、1使用を1イベントで渡す。
    const [row] = calculateMoveResults({
      attacker: {
        ...seqDefender, moves: [moveName, null, null, null],
        moveInputs: input.defenderMoveInputs && slot >= 0 ? [input.defenderMoveInputs[slot]] : undefined,
        movePowers: [powerOverride, null, null, null],
      },
      defender: target, field: battleField,
    })
    if (!row) return null
    const first = crit ? row.critResult : row.result
    const raw = (crit ? row.rawCritResult : row.rawResult) ?? first
    const perHit = crit
      ? row.critPerHitResults ?? row.weakArmorCritPerHitResults
      : row.perHitResults ?? row.weakArmorPerHitResults
    const tail = crit ? row.weakArmorVariableRawCritResults : row.weakArmorVariableRawResults
    let hitCountDist
    let count: number
    if (!multi) count = perHit?.length ?? 1
    else if (multi.type === 'variable') {
      hitCountDist = getVariableMultiHitDist(seqDefender.abilityName, seqDefender.itemName)
      count = Math.max(...hitCountDist.map(d => d.hits))
    } else {
      count = multi.type === 'fixed' ? multi.count : multi.powers.length
    }
    const hits = Array.from({ length: count }, (_, i) => {
      const hit = perHit?.[i] ?? (i === 0 ? first : i === 1 ? raw : tail?.[i - 2] ?? raw)
      return Array.from(hit.rolls)
    })
    return { dmg: hits[0], hits, hitCountDist }
  } catch {
    return null
  }
}
