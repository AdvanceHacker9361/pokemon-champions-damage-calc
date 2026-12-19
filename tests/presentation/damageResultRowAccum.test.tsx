import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { attackPayload, makeResult } from './summaryTestUtils'

describe('DamageResultRow: + 加算 フィードバックと件数', () => {
  beforeEach(() => {
    useAttackerStore.getState().setPokemon(445)
    useDefenderStore.getState().setPokemon(445)
  })
  afterEach(() => {
    vi.useRealTimers()
    cleanup()
    useProgressionStore.getState().clear()
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('押すと 1.2 秒間「✓ 追加済」になり、件数ピル×N と 時系列へ↓ が出る', () => {
    vi.useFakeTimers()
    const r = makeResult(30)
    render(<DamageResultRow moveName="じしん" result={r} critResult={r} />)
    const btn = screen.getByRole('button', { name: 'じしんをダメージ進行へ追加' })
    expect(btn.textContent).toBe('+ 加算')
    expect(screen.queryByLabelText(/時系列に追加済み/)).toBeNull()

    fireEvent.click(btn)
    expect(btn.textContent).toBe('✓ 追加済')
    expect(useProgressionStore.getState().events.length).toBe(1)
    expect(screen.getByLabelText('時系列に追加済み 1回').textContent).toBe('×1')
    expect(screen.getByRole('button', { name: '時系列へ↓' })).toBeTruthy()

    act(() => { vi.advanceTimersByTime(1199) })
    expect(btn.textContent).toBe('✓ 追加済')
    act(() => { vi.advanceTimersByTime(2) })
    expect(btn.textContent).toBe('+ 加算')
  })

  it('既存イベントの usages を合算して表示し、他の技は数えない', () => {
    useProgressionStore.getState().addAttack(attackPayload('じしん', 30, 3))
    useProgressionStore.getState().addAttack(attackPayload('げきりん', 30, 2))
    const r = makeResult(30)
    render(<DamageResultRow moveName="じしん" result={r} critResult={r} />)
    expect(screen.getByLabelText('時系列に追加済み 3回').textContent).toBe('×3')
  })

  it('時系列へ↓ は #damage-progression へスクロール', () => {
    const target = document.createElement('div')
    target.id = 'damage-progression'
    const spy = vi.fn()
    target.scrollIntoView = spy
    document.body.appendChild(target)
    useProgressionStore.getState().addAttack(attackPayload('じしん', 30))
    const r = makeResult(30)
    render(<DamageResultRow moveName="じしん" result={r} critResult={r} />)
    fireEvent.click(screen.getByRole('button', { name: '時系列へ↓' }))
    expect(spy).toHaveBeenCalled()
    target.remove()
  })

  it('「主操作」「詳細」ラベルと不可視スペーサーは無い / KO ピルと DamageBar を持つ', () => {
    const r = makeResult(30)
    const { container } = render(<DamageResultRow moveName="じしん" result={r} critResult={r} />)
    expect(screen.queryByText('主操作')).toBeNull()
    expect(screen.queryByText('詳細')).toBeNull()
    expect(container.querySelector('.invisible')).toBeNull()
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toMatch(/^ダメージ/)
    expect(screen.getByText('倒せない')).toBeTruthy()
  })
})
