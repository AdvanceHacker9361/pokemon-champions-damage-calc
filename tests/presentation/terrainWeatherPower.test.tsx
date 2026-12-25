import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { computeIncomingRolls } from '@/presentation/hooks/battleSequence/incomingRolls'
import { toBattleState } from '@/presentation/hooks/battleSequence/battleStates'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { useAttackerStore as A, useDefenderStore as D } from '@/presentation/store/pokemonStore'
import { useFieldStore as F } from '@/presentation/store/fieldStore'
import { createDefaultBattleField } from '@/domain/models/BattleField'

beforeEach(() => {
  for (const store of [A, D]) {
    store.getState().setPokemon(445)
    store.getState().setAbility('なし')
    store.setState({ types: ['ノーマル'], itemName: null })
  }
  F.setState(createDefaultBattleField())
})
afterEach(() => {
  cleanup()
  A.getState().reset()
  D.getState().reset()
  F.setState(createDefaultBattleField())
})

function attackerRow(name: string) {
  A.getState().setMove(0, name)
  return calculateMoveResults({ attacker: A.getState(), defender: D.getState(), field: F.getState() })[0]!
}

function incoming(name: string, powers: (number | null)[] = [null, null, null, null]) {
  D.getState().setMove(0, name)
  return computeIncomingRolls({
    moveName: name, crit: false, glaiveRushVulnerable: false,
    seqAttacker: toBattleState(A.getState()), seqDefender: toBattleState(D.getState()),
    defenderMoves: [name, null, null, null], defenderMovePowers: powers, field: F.getState(),
  })!
}

function renderSlots(side: 'attacker' | 'defender') {
  const self = (side === 'attacker' ? A : D).getState()
  render(<MoveSlots side={side} moves={self.moves} setMove={self.setMove}
    movePowers={self.movePowers} setMovePower={self.setMovePower} />)
}

describe('ワイドフォースの威力表示（技スロット・結果行）', () => {
  it('サイコフィールド下で技スロットと結果行の威力バッジが 120 になる', () => {
    F.setState({ terrain: 'サイコ' })
    const row = attackerRow('ワイドフォース')
    expect(row.result.basePower).toBe(120)
    renderSlots('attacker')
    expect(screen.getByText('威力120')).toBeTruthy()
    cleanup()
    render(<DamageResultRow {...row} />)
    expect(screen.getByText('威力120')).toBeTruthy()
  })

  it('サイコフィールド下でも使用者がひこうなら 80 のまま', () => {
    F.setState({ terrain: 'サイコ' })
    A.setState({ types: ['ひこう'] })
    const row = attackerRow('ワイドフォース')
    expect(row.result.basePower).toBe(80)
    renderSlots('attacker')
    expect(screen.getByText('威力80')).toBeTruthy()
  })

  it('被ダメ側（防御側パネルのワイドフォース）でもサイコフィールドの威力上昇を反映する', () => {
    const plain = incoming('ワイドフォース').dmg
    F.setState({ terrain: 'サイコ' })
    const boosted = incoming('ワイドフォース').dmg
    expect(boosted[0]).toBeGreaterThan(plain[0])
    renderSlots('defender')
    expect(screen.getByText('威力120')).toBeTruthy()
    // 防御側（撃つ側）がふうせんなら上昇しない
    cleanup()
    D.setState({ itemName: 'ふうせん' })
    renderSlots('defender')
    expect(screen.getByText('威力80')).toBeTruthy()
    expect(incoming('ワイドフォース').dmg).toEqual(plain)
  })
})

describe('ライジングボルトの威力表示', () => {
  it('エレキフィールド下で威力140、威力選択ボタンは出さない', () => {
    F.setState({ terrain: 'エレキ' })
    const row = attackerRow('ライジングボルト')
    expect(row.result.basePower).toBe(140)
    renderSlots('attacker')
    expect(screen.getByText('威力140')).toBeTruthy()
    expect(screen.queryByRole('group', { name: '威力の選択' })).toBeNull()
  })

  it('エレキフィールド下でも防御側がひこうなら 70', () => {
    F.setState({ terrain: 'エレキ' })
    D.setState({ types: ['ひこう'] })
    expect(attackerRow('ライジングボルト').result.basePower).toBe(70)
    renderSlots('attacker')
    expect(screen.getByText('威力70')).toBeTruthy()
  })

  it('被ダメ側でもエレキフィールドの威力2倍を反映し、保存済みの威力選択70より場の条件を優先する', () => {
    const plain = incoming('ライジングボルト').dmg
    F.setState({ terrain: 'エレキ' })
    const boosted = incoming('ライジングボルト', [70, null, null, null]).dmg
    expect(boosted[0]).toBeGreaterThan(plain[0] * 1.8)
    renderSlots('defender')
    expect(screen.getByText('威力140')).toBeTruthy()
  })
})

describe('アイアンローラーの失敗表示', () => {
  it('フィールドがなければ結果行に「失敗」を表示する', () => {
    const row = attackerRow('アイアンローラー')
    render(<DamageResultRow {...row} />)
    expect(screen.getByText('失敗')).toBeTruthy()
  })
  it('被ダメ側でもフィールドがなければ失敗として扱う', () => {
    expect(incoming('アイアンローラー').blocked).toBe('失敗（フィールドがない）')
    F.setState({ terrain: 'グラス' })
    expect(incoming('アイアンローラー').blocked).toBeUndefined()
  })
})
