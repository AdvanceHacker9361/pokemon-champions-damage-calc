import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { UsageStepper } from '@/presentation/components/results/eventRow/UsageStepper'
import { RowControls } from '@/presentation/components/results/eventRow/RowControls'
import { EventRow } from '@/presentation/components/results/EventRow'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import { attackPayload } from './timelineTestUtils'

afterEach(cleanup)

describe('UsageStepper', () => {
  it('増減ボタンが usages±1 を通知する', () => {
    const onChange = vi.fn()
    render(<UsageStepper usages={3} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '回数を減らす' }))
    fireEvent.click(screen.getByRole('button', { name: '回数を増やす' }))
    expect(onChange.mock.calls).toEqual([[2], [4]])
    expect(screen.getByText('×3')).toBeTruthy()
  })

  it('1 で減少、9 で増加が無効', () => {
    const { rerender } = render(<UsageStepper usages={1} onChange={vi.fn()} />)
    expect((screen.getByRole('button', { name: '回数を減らす' }) as HTMLButtonElement).disabled).toBe(true)
    rerender(<UsageStepper usages={9} onChange={vi.fn()} />)
    expect((screen.getByRole('button', { name: '回数を増やす' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

function controls(idx: number, total: number) {
  const h = { onInsertAfter: vi.fn(), onMoveUp: vi.fn(), onMoveDown: vi.fn(), onRemove: vi.fn() }
  render(
    <RowControls
      idx={idx} total={total}
      insertCtx={{ attackerCanMega: false, defenderCanMega: false }}
      {...h}
    />,
  )
  return h
}

describe('RowControls', () => {
  it('↑↓・削除がそれぞれのハンドラを呼ぶ', () => {
    const h = controls(1, 3)
    fireEvent.click(screen.getByRole('button', { name: 'イベントを上へ移動' }))
    fireEvent.click(screen.getByRole('button', { name: 'イベントを下へ移動' }))
    fireEvent.click(screen.getByRole('button', { name: 'イベントを削除' }))
    expect(h.onMoveUp).toHaveBeenCalledTimes(1)
    expect(h.onMoveDown).toHaveBeenCalledTimes(1)
    expect(h.onRemove).toHaveBeenCalledTimes(1)
  })

  it('先頭は上へ、末尾は下へ移動できない', () => {
    controls(0, 1)
    expect((screen.getByRole('button', { name: 'イベントを上へ移動' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'イベントを下へ移動' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('「＋」でメニューを開閉する', () => {
    controls(0, 2)
    const plus = screen.getByRole('button', { name: 'このイベントの直後に挿入' })
    expect(plus.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(plus)
    expect(plus.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0)
  })
})

describe('EventRow 振り分け', () => {
  const base = {
    idx: 0, total: 1, isHighlighted: false,
    insertCtx: { attackerCanMega: false, defenderCanMega: false },
    attackerMaxHp: 100, defenderMaxHp: 200, defenderMoveOptions: [] as string[],
    attackerMegaOptions: [], defenderMegaOptions: [],
    onSetAttackUsages: vi.fn(), onRemove: vi.fn(), onMoveUp: vi.fn(), onMoveDown: vi.fn(),
    onInsertAfter: vi.fn(), onUpdate: vi.fn(),
  }

  it('固定化行は「固定」バッジを出し、量の編集は onUpdate に流れる', () => {
    const onUpdate = vi.fn()
    const ev: ProgressionEvent = { kind: 'defenderConst', id: 'p', amount: 5, label: 'すな', source: 'pinned' }
    render(<EventRow {...base} ev={ev} onUpdate={onUpdate} />)
    expect(screen.getByText('固定')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('防御側ダメの量'), { target: { value: '12' } })
    expect(onUpdate).toHaveBeenCalledWith({ amount: 12 })
  })

  it('攻撃行の回数変更は id つきで通知される', () => {
    const onSetAttackUsages = vi.fn()
    const ev: ProgressionEvent = { kind: 'attack', id: 'atk1', ...attackPayload('技', [10, 20], 2) }
    render(<EventRow {...base} ev={ev} onSetAttackUsages={onSetAttackUsages} />)
    fireEvent.click(screen.getByRole('button', { name: '回数を増やす' }))
    expect(onSetAttackUsages).toHaveBeenCalledWith('atk1', 3)
  })
})
