import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { calcRollPercent, type DamageResult } from '@/domain/models/DamageResult'
import { calcKoProbability } from '@/domain/calculators/KoProbabilityCalc'

function makeResult(): DamageResult {
  const rolls = Array.from({ length: 16 }, () => 30) as unknown as DamageResult['rolls']
  const hp = 200
  return {
    rolls, min: 30, max: 30,
    percentMin: calcRollPercent(30, hp), percentMax: calcRollPercent(30, hp),
    koResult: calcKoProbability(rolls as unknown as number[], hp),
  } as unknown as DamageResult
}

function row(move: string) {
  const r = makeResult()
  render(<DamageResultRow moveName={move} result={r} critResult={r} />)
}

describe('みがわり貫通バッジ', () => {
  afterEach(() => {
    cleanup()
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('すじがねいり（メガエアームド）× 非音技 → 表示', () => {
    useAttackerStore.getState().setPokemon(227)
    useAttackerStore.setState({ effectiveAbility: 'すじがねいり' })
    row('いわなだれ')
    expect(screen.getByText('みがわり貫通')).toBeTruthy()
  })

  it('無関係な特性 × 音技 → 表示', () => {
    useAttackerStore.getState().setPokemon(445)
    useAttackerStore.setState({ effectiveAbility: 'ちどりあし' })
    row('ハイパーボイス')
    expect(screen.getByText('みがわり貫通')).toBeTruthy()
  })

  it('無関係な特性 × 非音技 → 非表示', () => {
    useAttackerStore.getState().setPokemon(445)
    useAttackerStore.setState({ effectiveAbility: 'ちどりあし' })
    row('いわなだれ')
    expect(screen.queryByText('みがわり貫通')).toBeNull()
  })
})
