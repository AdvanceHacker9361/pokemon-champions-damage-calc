import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DamageSummaryBar, MobileQuickSummaryBar } from '@/presentation/components/results/DamageSummaryHeader'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useResultStore } from '@/presentation/store/resultStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { attackPayload, makeResult } from './summaryTestUtils'

function setup() {
  useAttackerStore.getState().setPokemon(445)
  useDefenderStore.getState().setPokemon(445)
  useDefenderStore.setState({ baseStats: { hp: 125, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 } })
}

describe('DamageSummaryBar（デスクトップ）', () => {
  beforeEach(setup)
  afterEach(() => {
    cleanup()
    useProgressionStore.getState().clear()
    useResultStore.setState({ results: [] })
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('累積が無ければ何も描画しない', () => {
    const { container } = render(<DamageSummaryBar />)
    expect(container.firstChild).toBeNull()
  })

  it('累積があると件数・経路・KO・操作ボタンを出し、クリアで消える', () => {
    useProgressionStore.getState().addAttack(attackPayload('げきりん', 70))
    useProgressionStore.getState().addAttack(attackPayload('じしん', 70))
    render(<DamageSummaryBar />)
    const bar = screen.getByRole('region', { name: '累積ダメージサマリー' })
    expect(bar.className).toContain('flow-summary')
    expect(bar.className).toContain('hidden')
    expect(bar.className).toContain('lg:block')
    expect(screen.getByText('累積 2件')).toBeTruthy()
    expect(screen.getByText('げきりん')).toBeTruthy()
    expect(screen.getByText('じしん')).toBeTruthy()
    expect(screen.getByText('140〜140')).toBeTruthy()
    expect(screen.getByRole('button', { name: '時系列を編集 ↓' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'クリア' }))
    expect(useProgressionStore.getState().events.length).toBe(0)
  })

  it('撃破が確定なら 確定KO ピル（danger-1）', () => {
    for (let i = 0; i < 4; i++) useProgressionStore.getState().addAttack(attackPayload('げきりん', 70))
    render(<DamageSummaryBar />)
    const pill = screen.getByLabelText(/累積の撃破判定/)
    expect(pill.textContent).toBe('確定KO')
    expect(pill.className).toContain('text-danger-1')
  })

  it('[時系列を編集 ↓] は #damage-progression へスクロールする', () => {
    const target = document.createElement('div')
    target.id = 'damage-progression'
    const spy = vi.fn()
    target.scrollIntoView = spy
    document.body.appendChild(target)
    useProgressionStore.getState().addAttack(attackPayload('げきりん'))
    render(<DamageSummaryBar />)
    fireEvent.click(screen.getByRole('button', { name: '時系列を編集 ↓' }))
    expect(spy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    target.remove()
  })
})

describe('MobileQuickSummaryBar', () => {
  beforeEach(setup)
  afterEach(() => {
    cleanup()
    useProgressionStore.getState().clear()
    useResultStore.setState({ results: [] })
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('結果なし: プレースホルダー + 交代ボタン', () => {
    const onSwap = vi.fn()
    render(<MobileQuickSummaryBar onSwap={onSwap} />)
    expect(screen.getByText('技を選ぶと最大ダメージが表示されます')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '攻守交代' }))
    expect(onSwap).toHaveBeenCalledTimes(1)
  })

  it('未加算: 最大技とKOピル + [結果へ↓]', () => {
    useResultStore.setState({
      results: [
        { slotIndex: 0, moveName: 'じしん', result: makeResult(40), critResult: makeResult(60) },
        { slotIndex: 1, moveName: 'げきりん', result: makeResult(110), critResult: makeResult(150) },
      ],
    })
    render(<MobileQuickSummaryBar onSwap={() => {}} />)
    expect(screen.getByText('げきりん')).toBeTruthy()
    expect(screen.getByText('110〜110')).toBeTruthy()
    expect(screen.getByText('確定2発')).toBeTruthy()
    expect(screen.getByRole('button', { name: '結果へ↓' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '進行へ↓' })).toBeNull()
  })

  it('変動連続技は1発の幅と加重KOを表示する', () => {
    useResultStore.setState({
      results: [{ slotIndex: 0, moveName: 'スケイルショット', result: makeResult(50), critResult: makeResult(75) }],
    })
    render(<MobileQuickSummaryBar onSwap={() => {}} />)
    expect(screen.getByText('50〜50')).toBeInTheDocument()
    expect(screen.getByText('加重KO 30.0%')).toBeInTheDocument()
  })

  it('加算あり: 累積(N件) + [進行へ↓]', () => {
    useProgressionStore.getState().addAttack(attackPayload('げきりん', 60))
    render(<MobileQuickSummaryBar onSwap={() => {}} />)
    expect(screen.getByText('累積(1件):')).toBeTruthy()
    expect(screen.getByRole('button', { name: '進行へ↓' })).toBeTruthy()
  })
})
