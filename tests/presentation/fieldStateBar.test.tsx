import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FieldStateBar } from '@/presentation/components/field/FieldStateBar'
import { useFieldStore } from '@/presentation/store/fieldStore'

function resetField() {
  useFieldStore.setState({
    isAttackerTailwind: false, isDefenderTailwind: false,
    weather: null, terrain: null, isReflect: false, isLightScreen: false,
    isAuroraVeil: false, isTrickRoom: false, isGravity: false,
  })
}

describe('FieldStateBar', () => {
  afterEach(() => { cleanup(); resetField() })

  it('デフォルトは折りたたみで「指定なし」', () => {
    render(<FieldStateBar />)
    expect(screen.getByText('指定なし')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: /設定を開く/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'リフレクター' })).toBeNull()
  })

  it('有効な項目は解除チップとして現れ、× で解除できる', () => {
    useFieldStore.setState({ weather: 'はれ', isReflect: true })
    render(<FieldStateBar />)
    expect(screen.queryByText('指定なし')).toBeNull()
    expect(screen.getByLabelText('有効な場の効果 2件')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'はれを解除' }))
    expect(useFieldStore.getState().weather).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'リフレクターを解除' }))
    expect(useFieldStore.getState().isReflect).toBe(false)
  })

  it('展開すると全コントロールに届き、すべて解除できる', () => {
    useFieldStore.setState({ terrain: 'エレキ', isGravity: true })
    render(<FieldStateBar />)
    fireEvent.click(screen.getByRole('button', { name: /設定を開く/ }))
    expect(screen.getByRole('button', { name: /閉じる/ }).getAttribute('aria-expanded')).toBe('true')
    for (const name of ['ひかりのかべ', 'オーロラベール', 'トリックルーム', 'じゅうりょく', 'あめ', 'ゆき', 'サイコ', 'ミスト']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('button', { name: 'トリックルーム' }))
    expect(useFieldStore.getState().isTrickRoom).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'すべて解除' }))
    const s = useFieldStore.getState()
    expect([s.weather, s.terrain, s.isGravity, s.isTrickRoom, s.isReflect]).toEqual([null, null, false, false, false])
    expect(screen.getByText('指定なし')).toBeTruthy()
  })

  it('おいかぜは両側で独立し、一括で解除できる', () => {
    render(<FieldStateBar />)
    fireEvent.click(screen.getByRole('button', { name: /設定を開く/ }))
    for (const name of ['おいかぜ（攻撃側）', 'おいかぜ（防御側）']) {
      const toggle = screen.getByRole('button', { name })
      expect(toggle.getAttribute('aria-pressed')).toBe('false')
      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-pressed')).toBe('true')
    }
    expect(screen.getByText(/その側のすばやさ2倍/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'すべて解除' }))
    expect(useFieldStore.getState()).toMatchObject({ isAttackerTailwind: false, isDefenderTailwind: false })
  })

  it('何も有効でなければすべて解除は出ない', () => {
    render(<FieldStateBar />)
    fireEvent.click(screen.getByRole('button', { name: /設定を開く/ }))
    expect(screen.queryByRole('button', { name: 'すべて解除' })).toBeNull()
  })
})
