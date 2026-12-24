import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'

function matchup(side: 'attacker' | 'defender', name: string) {
  const [acting, target] = side === 'attacker'
    ? [useAttackerStore, useDefenderStore] : [useDefenderStore, useAttackerStore]
  acting.getState().setMove(0, name)
  const self = acting.getState()
  const other = target.getState()
  const [row] = calculateMoveResults({
    attacker: { ...self, abilityName: self.effectiveAbility },
    defender: { ...other, abilityName: other.effectiveAbility },
    field: createDefaultBattleField(),
  })
  return { row, self }
}

describe('可変威力技の表示', () => {
  beforeEach(() => {
    useAttackerStore.getState().setPokemon(894)
    useDefenderStore.getState().setPokemon(143)
  })
  afterEach(() => {
    cleanup()
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it.each(['エレキボール', 'ヒートスタンプ'])('%s のダメージ幅と威力バッジ', name => {
    const { row } = matchup('attacker', name)
    const { min, max, basePower } = row.result
    render(<DamageResultRow {...row} />)
    expect(screen.queryByText('効果がない')).toBeNull()
    expect(min).toBeGreaterThan(0)
    expect(screen.getByText(`${min}〜${max}`)).toBeTruthy()
    expect(screen.getByText(`威力${basePower}`)).toBeTruthy()
  })

  it.each(['じめん', 'ちくでん'])('%s で無効なら「効果がない」を維持', reason => {
    if (reason === 'じめん') useDefenderStore.setState({ types: ['じめん'] })
    else useDefenderStore.setState({ effectiveAbility: 'ちくでん' })
    const { row } = matchup('attacker', 'エレキボール')
    render(<DamageResultRow {...row} />)
    expect(screen.getByText('効果がない')).toBeTruthy()
  })

  it.each([
    ['attacker', 'エレキボール', 'S比 自分165 / 相手75'],
    ['defender', 'ジャイロボール', 'S比 相手165 / 自分75'],
    ['defender', 'ヒートスタンプ', '体重比 6.3倍 (自分920.0kg / 相手145.0kg)'],
  ] as const)('%s の %s は計算結果と同じ向き・威力', (side, name, title) => {
    useAttackerStore.setState({ effectiveAbility: 'クォークチャージ', abilityActivated: true, status: 'まひ' })
    useDefenderStore.setState({ effectiveAbility: 'ヘヴィメタル', itemName: 'こだわりスカーフ' })
    const { row, self } = matchup(side, name)
    render(<MoveSlots side={side} moves={self.moves} setMove={self.setMove}
      movePowers={self.movePowers} setMovePower={self.setMovePower} />)
    const label = `威力${row.result.basePower}`
    expect(screen.getByText(label).title).toBe(`${title} → ${label}`)
  })
})
