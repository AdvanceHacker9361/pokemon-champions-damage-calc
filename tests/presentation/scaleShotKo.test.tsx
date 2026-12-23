import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { executeDamageCalculation } from '@/application/usecases/CalculateDamageUseCase'
import { createSpDistribution } from '@/domain/models/StatPoints'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { calcVariableMultiHitKo, calcVariableMultiHitKoWithCrit, getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'

const baseStats = { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 }
const attackerSp = createSpDistribution({ hp: 2, atk: 32, spe: 32 })
const defenderSp = createSpDistribution({ atk: 31, def: 3, spe: 32 })
const attackerNatures = { spa: 1.1, spe: 1.1 }
const defenderNatures = { atk: 1.1, spa: 1.1 }
const move = MoveRepository.findByName('スケイルショット')!
const normalRolls = [44,44,44,44,48,48,48,48,48,48,50,50,50,50,50,54]
const critRolls = [66,68,68,68,72,72,72,72,74,74,74,74,78,78,78,80]
const weightedKo = 0.29296875
// 各発の384等確率事象（通常16×23、急所16）を独立に畳み込んだ厳密値。
const weightedCritKo = 335115937 / 1132462080

afterEach(() => {
  cleanup()
  useProgressionStore.getState().clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
})

describe('V5.0.1 スケイルショット', () => {
  it('実際のダメージ計算から技行・パネル・累積・進行まで一致する', () => {
    const common = { baseStats, types: ['ドラゴン', 'じめん'] as ('ドラゴン' | 'じめん')[], itemName: null, ranks: {}, status: null }
    const attacker = { ...common, sp: attackerSp, statNatures: attackerNatures, abilityName: 'さめはだ' }
    const defender = { ...common, sp: defenderSp, statNatures: defenderNatures, abilityName: 'すながくれ' }
    const input = { attacker, defender, move, field: createDefaultBattleField() }
    const result = executeDamageCalculation(input)
    const critResult = executeDamageCalculation({ ...input, isCritical: true })
    expect(result.defenderMaxHp).toBe(183)
    expect(result.rolls).toEqual(normalRolls)
    expect(critResult.rolls).toEqual(critRolls)

    const normal = calcVariableMultiHitKo(normalRolls, 183)
    expect(normal.perHit.map(h => h.prob)).toEqual([0.35, 0.35, 0.15, 0.15])
    expect(normal.perHit.map(h => h.koProbForHits)).toEqual([0, 0, 0.953125, 1])
    expect(normal.totalKoProb).toBeCloseTo(weightedKo, 12)
    expect(normal.expectedDmg).toBeCloseTo(148.8, 12)
    expect(normal.expectedDmg * 0.9).toBeCloseTo(133.92, 12)
    const crit = calcVariableMultiHitKoWithCrit(normalRolls, critRolls, 1 / 24, 183)
    expect(crit.totalKoProb).toBeCloseTo(weightedCritKo, 12)
    expect(crit.expectedDmg).toBeCloseTo(152.02916666666667, 12)

    useAttackerStore.getState().setPokemon(445)
    useDefenderStore.getState().setPokemon(445)
    useAttackerStore.setState({ sp: attackerSp, statNatures: attackerNatures, effectiveAbility: 'さめはだ' })
    useDefenderStore.setState({ sp: defenderSp, statNatures: defenderNatures, effectiveAbility: 'すながくれ' })
    render(<DamageResultRow moveName={move.name} result={result} critResult={critResult} />)
    expect(screen.getByText('加重KO 29.3%')).toBeInTheDocument()
    expect(screen.getByText('44〜54')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /連続技/ }))
    for (const label of ['2回 (35%)', '3回 (35%)', '4回 (15%)', '5回 (15%)', '95.3%', '確定', '29.3%', '29.6%']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(screen.getByText(/期待ダメ: 133.9/)).toBeInTheDocument()
    expect(screen.getByText(/期待ダメ: 136.8/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '急所' }))
    expect(screen.getByText('加重KO 65.0%')).toBeInTheDocument()
    expect(screen.getByText('66〜80')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '急所' }))
    fireEvent.click(screen.getByRole('button', { name: 'スケイルショットをダメージ進行へ追加' }))
    const acc = renderHook(() => useAccumulatedDamage(183)).result.current
    expect(acc.combinedProb).toBeCloseTo(weightedKo, 12)
    expect(acc.combinedProbWithCrit).toBeCloseTo(weightedCritKo, 12)
    act(() => useProgressionStore.getState().setAttackerStartHp(185))
    const seq = renderHook(() => useBattleSequence()).result.current
    expect(seq.result!.defenderKoProb).toBeCloseTo(weightedKo, 12)
    expect(seq.critResult!.defenderKoProb).toBeCloseTo(weightedCritKo, 12)
  })

  it.each([
    ['スキルリンク', null, 1],
    ['', 'いかさまダイス', 0.9765625],
    ['スキルリンク', 'いかさまダイス', 1],
  ] as const)('%s / %s の分布を維持する', (ability, item, expected) => {
    expect(calcVariableMultiHitKo(normalRolls, 183, getVariableMultiHitDist(ability, item)).totalKoProb).toBe(expected)
  })
})
