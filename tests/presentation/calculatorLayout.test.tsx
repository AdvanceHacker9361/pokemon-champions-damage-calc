import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Calculator } from '@/presentation/pages/Calculator'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useSessionStore } from '@/presentation/store/sessionStore'
import { useAttackerTabsStore, useDefenderTabsStore } from '@/presentation/store/pokemonTabsStore'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { attackPayload } from './summaryTestUtils'

function reset() {
  cleanup()
  useSessionStore.setState({ tabs: [], activeTabId: null })
  useAttackerTabsStore.setState({ tabs: [], activeTabId: null })
  useDefenderTabsStore.setState({ tabs: [], activeTabId: null })
  useProgressionStore.getState().clear()
  window.localStorage.clear()
}

function precedes(a: Element, b: Element): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
}

describe('Calculator ページ骨格', () => {
  afterEach(reset)

  it('DOM順 = 表示順: モバイルバー → 場 → 攻撃側 → 防御側 → 結果 → 進行', () => {
    const { container } = render(<Calculator />)
    const flow = container.querySelector('.calculator-flow')!
    const mobile = flow.querySelector('.flow-summary-mobile')!
    const field = flow.querySelector('.flow-field')!
    const attacker = flow.querySelector('.flow-attacker')!
    const defender = flow.querySelector('.flow-defender')!
    const results = container.querySelector('#damage-results')!
    const progression = container.querySelector('#damage-progression')
    expect(mobile.className).toContain('lg:hidden')
    expect(precedes(mobile, field)).toBe(true)
    expect(precedes(field, attacker)).toBe(true)
    expect(precedes(attacker, defender)).toBe(true)
    expect(precedes(defender, results)).toBe(true)
    // 進行セクションは別 agent 担当。id が付いていれば結果の後ろであること
    if (progression) expect(precedes(results, progression)).toBe(true)
    // 結果・進行は中央カラム内
    expect(flow.querySelector('.calculator-center-flow')!.contains(results)).toBe(true)
    // ページ内に各ブロックは 1 つだけ
    expect(container.querySelectorAll('#damage-results').length).toBe(1)
    expect(container.querySelectorAll('[aria-label="場の状態"]').length).toBe(1)
    // 孤立した旧モバイル交代行は無い
    expect(container.querySelector('.flow-swap-mobile')).toBeNull()
  })

  it('モバイルバーの ⇆ 交代 で攻守が入れ替わる', () => {
    render(<Calculator />)
    const atk = useAttackerStore.getState().pokemonId
    const def = useDefenderStore.getState().pokemonId
    expect(atk).not.toBe(def)
    fireEvent.click(screen.getAllByRole('button', { name: '攻守交代' })[0])
    expect(useAttackerStore.getState().pokemonId).toBe(def)
    expect(useDefenderStore.getState().pokemonId).toBe(atk)
  })

  it('累積が無ければデスクトップサマリーは出ず、あれば場の後ろ・攻撃側の前に出る', () => {
    const { container } = render(<Calculator />)
    expect(container.querySelector('.flow-summary')).toBeNull()
    act(() => { useProgressionStore.getState().addAttack(attackPayload('じしん', 30)) })
    const summary = container.querySelector('.flow-summary')!
    expect(summary).not.toBeNull()
    expect(precedes(container.querySelector('.flow-field')!, summary)).toBe(true)
    expect(precedes(summary, container.querySelector('.flow-attacker')!)).toBe(true)
  })
})
