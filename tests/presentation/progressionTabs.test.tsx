import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ProgressionTabs } from '@/presentation/components/results/ProgressionTabs'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'

function reset() {
  useProgressionStore.getState().clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
}

beforeEach(reset)
afterEach(() => {
  cleanup()
  reset()
})

function renderTabs() {
  render(<ProgressionTabs defenderMaxHp={200} attackerMaxHp={100} />)
}

function addEffect(kind: 'damage' | 'recover' | 'leechSeed', presetKey: string) {
  useProgressionStore.getState().addPassiveEffect({
    side: 'defender', kind, amount: { type: 'fixed', value: 10 }, timing: 'turnEnd',
    count: 1, startTurn: 1, order: 1, presetKey, label: presetKey,
  })
}

describe('ProgressionTabs', () => {
  it('3タブ（定数ダメ / 常時回復 / きのみ）で、イベントタブは無い。デフォルトは定数ダメが開いている', () => {
    renderTabs()
    const names = screen.getAllByRole('tab').map(t => t.textContent?.trim())
    expect(names).toEqual(['定数ダメ▾', '常時回復', 'きのみ'])
    expect(screen.queryByRole('tab', { name: 'イベント' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '定数ダメ' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('passive-row-sandstorm')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '＋攻撃側被ダメ' })).not.toBeInTheDocument()
  })

  it('常時回復タブは 割合 / 固定値 のカタログ（単発サブタブ無し）', () => {
    renderTabs()
    fireEvent.click(screen.getByRole('tab', { name: '常時回復' }))
    expect(screen.getByTestId('passive-row-leftovers')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '単発' })).not.toBeInTheDocument()
  })

  it('きのみタブで BerrySection（きのみ回復量入力）が開く', () => {
    renderTabs()
    fireEvent.click(screen.getByRole('tab', { name: 'きのみ' }))
    expect(screen.getByLabelText('きのみ回復量')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '攻撃側' })).toBeInTheDocument()
  })

  it('バッジ: 手動の常時効果の件数（ダメージ系にはやどりぎを含む）とタブのアクセシブル名に反映される', () => {
    renderTabs()
    expect(screen.getByRole('tab', { name: '定数ダメ' })).toBeInTheDocument()
    act(() => {
      addEffect('damage', 'a')
      addEffect('leechSeed', 'b')
      addEffect('recover', 'c')
    })
    expect(screen.getByRole('tab', { name: '定数ダメ 2件' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '常時回復 1件' })).toBeInTheDocument()
  })

  it('バッジ: 持ち物・状態異常から自動導出された効果も数える（防御側 やけど → 定数ダメ 1件）', () => {
    renderTabs()
    act(() => { useDefenderStore.getState().setStatus('やけど') })
    expect(screen.getByRole('tab', { name: '定数ダメ 1件' })).toBeInTheDocument()
  })

  it('バッジ: きのみ設定中は ON と側（防 / 攻 / 攻防）を出す', () => {
    renderTabs()
    expect(screen.getByRole('tab', { name: 'きのみ' })).toBeInTheDocument()
    act(() => { useProgressionStore.getState().setBerry('defender', { amount: 40 }) })
    expect(screen.getByRole('tab', { name: 'きのみ 設定中（防御側）' })).toHaveTextContent('ON 防')
    act(() => { useProgressionStore.getState().setBerry('attacker', { amount: 20 }) })
    expect(screen.getByRole('tab', { name: 'きのみ 設定中（攻撃側・防御側）' })).toHaveTextContent('ON 攻防')
  })

  it('矢印キーでタブ間をナビゲートできる（ArrowRight → ArrowLeft）', () => {
    renderTabs()
    const damageTab = screen.getByRole('tab', { name: '定数ダメ' })
    const recoverTab = screen.getByRole('tab', { name: '常時回復' })
    damageTab.focus()
    fireEvent.keyDown(damageTab, { key: 'ArrowRight' })
    expect(recoverTab).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(recoverTab)
    expect(recoverTab).toHaveAttribute('tabindex', '0')
    expect(damageTab).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(recoverTab, { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: '定数ダメ' })).toHaveAttribute('aria-selected', 'true')
  })

  it('End キーで最後のタブ（きのみ）へ、Home キーで最初のタブへ移動する', () => {
    renderTabs()
    const first = screen.getByRole('tab', { name: '定数ダメ' })
    first.focus()
    fireEvent.keyDown(first, { key: 'End' })
    expect(screen.getByRole('tab', { name: 'きのみ' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'きのみ' }), { key: 'Home' })
    expect(screen.getByRole('tab', { name: '定数ダメ' })).toHaveAttribute('aria-selected', 'true')
  })

  it('選択中のタブをもう一度押すとパネルが閉じ（aria-expanded=false）、再度押すと開く', () => {
    renderTabs()
    const tab = screen.getByRole('tab', { name: '定数ダメ' })
    expect(tab).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tabpanel')).toBeVisible()

    fireEvent.click(tab)
    expect(tab).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument()

    fireEvent.click(tab)
    expect(tab).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tabpanel')).toBeVisible()
  })

  it('閉じている状態で別タブを押すと、そのタブが開く', () => {
    renderTabs()
    fireEvent.click(screen.getByRole('tab', { name: '定数ダメ' }))
    fireEvent.click(screen.getByRole('tab', { name: 'きのみ' }))
    expect(screen.getByRole('tab', { name: 'きのみ' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('きのみ回復量')).toBeVisible()
  })

  it('タブ見出しの高さは h-8', () => {
    renderTabs()
    for (const tab of screen.getAllByRole('tab')) expect(tab.className).toContain('h-8')
  })
})
