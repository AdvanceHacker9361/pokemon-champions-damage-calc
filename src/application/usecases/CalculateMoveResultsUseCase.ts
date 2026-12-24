import { beatUpPowers, moveRule, type MoveOutcome } from '@/domain/calculators/FixedDamage'
import type { MoveInput } from '@/domain/models/MoveInput'
import { executeDamageCalculation, prepareMoveForCalculation, type PokemonBattleState } from './CalculateDamageUseCase'
import type { DamageResult } from '@/domain/models/DamageResult'
import { createTotalResult, prepareHitInputs } from './moveHitInputs'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { resolveReversalPower } from '@/domain/calculators/SpecialMoveCalc'
import { isShellSideArmPhysical } from '@/domain/calculators/ShellSideArm'
import type { BattleField } from '@/domain/models/BattleField'

type MoveSlots = readonly [string | null, string | null, string | null, string | null]
type MovePowerSlots = readonly [number | null, number | null, number | null, number | null]

export interface MoveSelectionState extends PokemonBattleState {
  moveInputs?: readonly MoveInput[]
  moves: MoveSlots
  movePowers: MovePowerSlots
}

export interface CalculatedMoveResult {
  outcome?: MoveOutcome
  slotIndex: number
  moveName: string
  result: DamageResult
  critResult: DamageResult
  perHitResults?: DamageResult[]
  critPerHitResults?: DamageResult[]
  rawResult?: DamageResult
  rawCritResult?: DamageResult
  weakArmorPerHitResults?: DamageResult[]
  weakArmorCritPerHitResults?: DamageResult[]
  weakArmorVariableRawResults?: DamageResult[]
  weakArmorVariableRawCritResults?: DamageResult[]
  /** シェルアームズが物理（接触）技として計算されたか */
  shellSideArmPhysical?: boolean
}

export interface CalculateMoveResultsInput {
  attackerStartHp?: number | null
  defenderStartHp?: number | null
  attacker: MoveSelectionState
  defender: PokemonBattleState
  field: BattleField
}

export function calculateMoveResults({
  attacker,
  defender,
  field, attackerStartHp, defenderStartHp,
}: CalculateMoveResultsInput): CalculatedMoveResult[] {
  return attacker.moves
    .map<CalculatedMoveResult | null>((moveName, slotIdx) => {
      if (!moveName) return null

      let move = MoveRepository.findByName(moveName)
      if (!move || move.category === '変化') return null

      const moveInput = attacker.moveInputs?.[slotIdx]
      if (moveRule(move)) {
        const result = executeDamageCalculation({ attacker, defender, move, field, moveInput, attackerStartHp, defenderStartHp })
        return { slotIndex: slotIdx, moveName, result, critResult: result, outcome: result.outcome }
      }
      if (move.special === 'beat-up') {
        const powers = beatUpPowers(attacker.baseStats.atk, moveInput?.allyBaseAtks)
        move = { ...move, multiHit: { type: 'escalating', powers } }
      }
      const powerOverride = attacker.movePowers[slotIdx]
      if (powerOverride !== null && move.powerOptions?.includes(powerOverride)) {
        move = { ...move, power: powerOverride }
      }

      if (move.special === 'reversal') {
        const maxHP = calculateHP(attacker.baseStats.hp, attacker.sp.hp)
        const resolvedPower = powerOverride ?? resolveReversalPower(maxHP, maxHP)
        move = { ...move, power: resolvedPower }
      }

      // シェルアームズ: 技使用時に1回だけ物理/特殊を判定する（以降の多段・くだけるよろい判定も解決後の分類で行う）
      move = prepareMoveForCalculation(move, attacker, defender)
      const shellSideArmPhysical = isShellSideArmPhysical(move) ? true : undefined

      try {
        const { inputAt, hasPerHitDefShift, needsRawResult } = prepareHitInputs({
          attacker, defender, move, field,
        })
        const alwaysCrit = move.alwaysCrit === true
        const identity = { slotIndex: slotIdx, moveName, shellSideArmPhysical, outcome: { kind: 'damage' as const } }

        if (move.multiHit?.type === 'escalating') {
          const { powers } = move.multiHit
          const calcHits = (isCritical: boolean) => powers.map((power, index) => {
            const input = inputAt(index)
            return executeDamageCalculation({ ...input, move: { ...input.move, power }, isCritical })
          })
          const perHitResults = calcHits(alwaysCrit)
          const critPerHitResults = calcHits(true)
          return {
            ...identity,
            result: createTotalResult(perHitResults),
            critResult: createTotalResult(critPerHitResults),
            perHitResults,
            critPerHitResults,
          }
        }

        const calculateHit = (index: number, isCritical: boolean) =>
          executeDamageCalculation({ ...inputAt(index), isCritical })
        const result = calculateHit(0, alwaysCrit)
        const critResult = calculateHit(0, true)

        // 可変回数技では2発目を rawResult、3〜5発目を別配列で返す。
        const multi = move.multiHit
        const fixed = hasPerHitDefShift && multi?.type === 'fixed' && multi.count > 1
        const variable = hasPerHitDefShift && multi?.type === 'variable'
        const range = (start: number, count: number, critical: boolean) =>
          Array.from({ length: count }, (_, i) => calculateHit(start + i, critical))

        return {
          ...identity,
          outcome: result.outcome ?? (result.max === 0 ? { kind: 'noEffect' } : identity.outcome),
          result,
          critResult,
          weakArmorPerHitResults: fixed ? range(0, multi.count, alwaysCrit) : undefined,
          weakArmorCritPerHitResults: fixed ? range(0, multi.count, true) : undefined,
          weakArmorVariableRawResults: variable ? range(2, 3, alwaysCrit) : undefined,
          weakArmorVariableRawCritResults: variable ? range(2, 3, true) : undefined,
          ...(needsRawResult && {
            rawResult: calculateHit(1, alwaysCrit),
            rawCritResult: calculateHit(1, true),
          }),
        }
      } catch {
        return null
      }
    })
    .filter((result): result is CalculatedMoveResult => result !== null)
}
