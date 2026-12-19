import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { runBattleSequence } from '@/domain/calculators/BattleSequenceCalc'
import { SequenceResultPanel } from '@/presentation/components/results/SequenceResultPanel'

afterEach(() => cleanup())

function seq(labels = ['一撃目', '二撃目'], dmg: number[][] = [[40, 60], [5]]) {
  return runBattleSequence(
    dmg.map(d => ({ kind: 'attack' as const, dmg: d })),
    100, 100, { labels },
  )
}

describe('SequenceResultPanel', () => {
  it('KPI: 最終撃破率の大きな数値と、攻撃側生存・両者生存などの内訳を出す', () => {
    const r = runBattleSequence([{ kind: 'attack', dmg: [40, 60] }, { kind: 'attack', dmg: [70] }], 100, 100, { labels: ['A', 'B'] })
    render(<SequenceResultPanel seqResult={r} attackerName="アタッカー" defenderName="ディフェンダー" />)
    const ko = within(screen.getByTestId('kpi-ko'))
    expect(ko.getAllByText('100%')[0]).toHaveClass('text-lg', 'font-bold', 'text-danger-1')
    expect(ko.getByText('確定撃破')).toBeInTheDocument()
    expect(ko.getByText('攻撃側生存')).toBeInTheDocument()
    expect(ko.getByText('攻撃側瀕死')).toBeInTheDocument()
    expect(ko.getByText('両者生存')).toBeInTheDocument()
    expect(ko.queryByText('両者瀕死')).not.toBeInTheDocument()
  })

  it('KPI: 乱数撃破は確定撃破と書かず、乱数色で表示する', () => {
    const r = runBattleSequence([{ kind: 'attack', dmg: [60, 140] }], 100, 100, { labels: ['A'] })
    render(<SequenceResultPanel seqResult={r} attackerName="A" defenderName="D" />)
    const ko = within(screen.getByTestId('kpi-ko'))
    expect(ko.queryByText('確定撃破')).not.toBeInTheDocument()
    expect(ko.getAllByText('50.0%')[0]).toHaveClass('text-danger-2')
  })

  it('KPI: 最終残HPの範囲（防御側 / 攻撃側）', () => {
    render(<SequenceResultPanel seqResult={seq()} attackerName="A" defenderName="D" />)
    const hp = within(screen.getByTestId('kpi-hp'))
    expect(hp.getByText('35〜55')).toBeInTheDocument()
    expect(hp.getByText('100')).toBeInTheDocument()
  })

  it('内側スクロール（max-h-[28rem]）と固定幅（min-w-[42rem]）が無い', () => {
    const { container } = render(<SequenceResultPanel seqResult={seq()} attackerName="A" defenderName="D" />)
    expect(container.innerHTML).not.toContain('max-h-[28rem]')
    expect(container.innerHTML).not.toContain('min-w-[42rem]')
    expect(container.innerHTML).not.toContain('overflow-auto')
  })

  it('テーブル（md 以上）とカードリスト（md 未満）の両方があり、カードに撃破率が出る', () => {
    render(<SequenceResultPanel seqResult={seq()} attackerName="A" defenderName="D" />)
    const table = screen.getByRole('table', { hidden: true })
    expect(table.parentElement?.className).toContain('hidden')
    expect(table.parentElement?.className).toContain('md:block')
    const cards = screen.getByTestId('sequence-step-cards')
    expect(cards.className).toContain('md:hidden')
    const items = within(cards).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('一撃目')
    expect(items[0]).toHaveTextContent('撃破 0.0%')
    expect(items[1]).toHaveTextContent('撃破 ')
    expect(items[1]).toHaveTextContent('瀕死 0.0%')
  })

  it('きのみ: 統計行は KPI に1回だけ。ステップのバッジはテーブル側 🍒防 50%、カード側は別表記', () => {
    const r = runBattleSequence(
      [{ kind: 'attack', dmg: [40, 60] }, { kind: 'attack', dmg: [5] }],
      100, 100, { defenderBerry: { threshold: 50, amount: 25 }, labels: ['一撃目', '二撃目'] },
    )
    render(<SequenceResultPanel seqResult={r} attackerName="A" defenderName="D" />)
    expect(screen.getAllByLabelText('きのみの発動統計')).toHaveLength(1)
    expect(screen.getByLabelText('きのみの発動統計').textContent).toContain('防御側 期待発動 0.50回 / 期待回復 12.5')
    expect(screen.getAllByText('🍒防 50%')).toHaveLength(1)
    expect(within(screen.getByTestId('sequence-step-cards')).getByText('🍒 防御側 50%')).toBeInTheDocument()
  })

  it('7ステップ以上は中間を折りたたみ、ボタンで全件を表示する', () => {
    const labels = Array.from({ length: 8 }, (_, i) => `S${i + 1}`)
    const r = runBattleSequence(labels.map(() => ({ kind: 'attack' as const, dmg: [1] })), 100, 100, { labels })
    render(<SequenceResultPanel seqResult={r} attackerName="A" defenderName="D" />)
    const cards = () => within(screen.getByTestId('sequence-step-cards')).getAllByRole('listitem')
    expect(cards()).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: '全8ステップを表示 ▾' }))
    expect(cards()).toHaveLength(8)
  })

  it('seqResult が null なら何も描画しない', () => {
    const { container } = render(<SequenceResultPanel seqResult={null} attackerName="A" defenderName="D" />)
    expect(container.innerHTML).toBe('')
  })
})
