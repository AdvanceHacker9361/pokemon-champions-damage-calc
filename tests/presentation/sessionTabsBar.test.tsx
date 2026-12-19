import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SessionTabsBar } from '@/presentation/components/session/SessionTabsBar'
import { TabMemo } from '@/presentation/components/session/TabMemo'
import { useSessionStore } from '@/presentation/store/sessionStore'
import { useAttackerStore } from '@/presentation/store/pokemonStore'
import { useAttackerTabsStore, useDefenderTabsStore } from '@/presentation/store/pokemonTabsStore'

function resetAll() {
  useSessionStore.setState({ tabs: [], activeTabId: null })
  useAttackerTabsStore.setState({ tabs: [], activeTabId: null })
  useDefenderTabsStore.setState({ tabs: [], activeTabId: null })
  window.localStorage.clear()
}

describe('SessionTabsBar', () => {
  beforeEach(() => {
    resetAll()
    useAttackerStore.getState().setPokemon(445)
    useSessionStore.getState().initFirstTab('タブ 1')
    useSessionStore.getState().createTab()
  })
  afterEach(() => { cleanup(); resetAll() })

  it('… メニューは aria-haspopup / Escape で閉じ、閉じる項目を持つ', () => {
    render(<SessionTabsBar />)
    const menuBtn = screen.getByRole('button', { name: 'タブ 1の操作メニュー' })
    expect(menuBtn.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.click(menuBtn)
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: '閉じる' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: '複製' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('非アクティブタブの × はモバイルでは隠れ（hidden sm:inline-flex）、アクティブは常に表示', () => {
    render(<SessionTabsBar />)
    const tabs = useSessionStore.getState().tabs
    const activeId = useSessionStore.getState().activeTabId
    const active = tabs.find(t => t.id === activeId)!
    const inactive = tabs.find(t => t.id !== activeId)!
    const activeClose = screen.getByRole('button', { name: `${active.name}を閉じる` })
    const inactiveClose = screen.getByRole('button', { name: `${inactive.name}を閉じる` })
    expect(activeClose.className).not.toContain('hidden')
    expect(inactiveClose.className).toContain('hidden sm:inline-flex')
  })

  it('× でタブを閉じる / ダブルクリックでリネーム', () => {
    render(<SessionTabsBar />)
    const first = useSessionStore.getState().tabs[0]
    fireEvent.doubleClick(screen.getByRole('tab', { name: new RegExp(first.name) }))
    const input = screen.getByDisplayValue(first.name)
    fireEvent.change(input, { target: { value: '改名' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(useSessionStore.getState().tabs[0].name).toBe('改名')
    const before = useSessionStore.getState().tabs.length
    fireEvent.click(screen.getByRole('button', { name: '改名を閉じる' }))
    expect(useSessionStore.getState().tabs.length).toBe(before - 1)
  })

  it('スクロール不要ならフェードは出ない', () => {
    render(<SessionTabsBar />)
    expect(screen.queryByTestId('tabs-fade-left')).toBeNull()
    expect(screen.queryByTestId('tabs-fade-right')).toBeNull()
  })
})

describe('TabMemo', () => {
  beforeEach(() => {
    resetAll()
    useAttackerStore.getState().setPokemon(445)
    useSessionStore.getState().initFirstTab('タブ 1')
  })
  afterEach(() => { cleanup(); resetAll() })

  it('空のときは「＋ 構築メモを追加」だけが見え、押すとエディタが開く', () => {
    render(<TabMemo />)
    const trigger = screen.getByRole('button', { name: /構築メモを追加/ })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(trigger)
    const ta = screen.getByRole('textbox')
    fireEvent.change(ta, { target: { value: '初手ガブ\n2行目' } })
    expect(useSessionStore.getState().tabs[0].memo).toBe('初手ガブ\n2行目')
  })

  it('入力済みは1行プレビューを出し、クリックで展開する', () => {
    const id = useSessionStore.getState().activeTabId!
    useSessionStore.getState().updateMemo(id, '初手ガブ\n2行目')
    render(<TabMemo />)
    expect(screen.getByText('初手ガブ')).toBeTruthy()
    expect(screen.queryByText('2行目')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /メモ/ }))
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('初手ガブ\n2行目')
    expect(screen.queryByText('初手ガブ')).toBeNull()
  })
})
