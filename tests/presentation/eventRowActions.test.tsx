import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { DamageProgressionPanel } from '@/presentation/components/results/DamageProgressionPanel'
import { INSERT_EVENT_ACTIONS } from '@/presentation/components/results/eventInsertActions'
import { useProgressionStore, type ProgressionEvent } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import {
  DEFENDER_MAX_HP, attackPayload, resetTimelineStores, setupPokemon,
} from './timelineTestUtils'

const MEGA = { key: 'mega-test', name: 'メガテスト' } as MegaPokemonRecord

function labels() {
  return useProgressionStore.getState().events.map(e => (e.kind === 'attack' ? e.label : e.kind))
}

function expectedShape(key: string): Partial<ProgressionEvent> {
  switch (key) {
    case 'incoming': return { kind: 'incoming' }
    case 'painSplit': return { kind: 'painSplit' }
    case 'setupTurn-attacker': return { kind: 'setupTurn', side: 'attacker' }
    case 'setupTurn-defender': return { kind: 'setupTurn', side: 'defender' }
    case 'substitute-attacker': return { kind: 'substitute', side: 'attacker' }
    case 'substitute-defender': return { kind: 'substitute', side: 'defender' }
    case 'megaEvolve-attacker': return { kind: 'megaEvolve', side: 'attacker', megaKey: 'mega-test' }
    case 'megaEvolve-defender': return { kind: 'megaEvolve', side: 'defender', megaKey: 'mega-test' }
    case 'rearmBerry-attacker': return { kind: 'rearmBerry', side: 'attacker' }
    case 'rearmBerry-defender': return { kind: 'rearmBerry', side: 'defender' }
    default: return { kind: key as ProgressionEvent['kind'] } // 定数/回復 4種
  }
}

describe('イベント挿入: 14アクションのディスパッチ', () => {
  beforeEach(() => {
    setupPokemon()
    useAttackerStore.setState({ canMega: true, availableMegas: [MEGA], megaKey: null })
    useDefenderStore.setState({ canMega: true, availableMegas: [MEGA], megaKey: null })
    useProgressionStore.getState().setBerry('attacker', { amount: 30, thresholdPct: 50 })
    useProgressionStore.getState().setBerry('defender', { amount: 30, thresholdPct: 50 })
  })
  afterEach(() => { cleanup(); resetTimelineStores() })

  it('クイック追加「＋その他」: 全14アクションが末尾にそれぞれ正しいイベントを追加する', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    for (const action of INSERT_EVENT_ACTIONS) {
      fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
      fireEvent.click(screen.getByRole('menuitem', { name: action.label }))
      const events = useProgressionStore.getState().events
      expect(events[events.length - 1], action.key).toMatchObject(expectedShape(action.key))
    }
    expect(useProgressionStore.getState().events).toHaveLength(14)
  })

  it('クイック追加の直接ボタンが末尾に被ダメ/防御側回復/定数ダメ/補助ターンを追加する', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: '＋被ダメ' }))
    fireEvent.click(screen.getByRole('button', { name: '＋防御側回復' }))
    fireEvent.click(screen.getByRole('button', { name: '＋定数ダメ' }))
    fireEvent.click(screen.getByRole('button', { name: '＋様子見/積み' }))
    expect(useProgressionStore.getState().events.map(e => e.kind))
      .toEqual(['incoming', 'defenderRecover', 'defenderConst', 'setupTurn'])
  })

  it('行の「＋」: 全14アクションがその行の直後に挿入される', () => {
    const store = useProgressionStore.getState()
    store.addAttack(attackPayload('先頭'))
    store.addAttack(attackPayload('末尾'))
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    for (const action of INSERT_EVENT_ACTIONS) {
      const before = useProgressionStore.getState().events.length
      fireEvent.click(screen.getAllByLabelText('このイベントの直後に挿入')[0])
      fireEvent.click(screen.getByRole('menuitem', { name: action.label }))
      const events = useProgressionStore.getState().events
      expect(events).toHaveLength(before + 1)
      expect(events[0]).toMatchObject({ kind: 'attack', label: '先頭' })
      expect(events[1], action.key).toMatchObject(expectedShape(action.key))
      expect(events[events.length - 1]).toMatchObject({ kind: 'attack', label: '末尾' })
    }
  })
})

describe('EventRow の操作', () => {
  beforeEach(() => {
    setupPokemon()
    const store = useProgressionStore.getState()
    store.addAttack(attackPayload('A'))
    store.addAttack(attackPayload('B'))
    store.addAttack(attackPayload('C'))
  })
  afterEach(() => { cleanup(); resetTimelineStores() })

  it('デスクトップ操作: ↑↓で入れ替わり、端の行は無効、✕で削除', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const ups = screen.getAllByLabelText('イベントを上へ移動')
    const downs = screen.getAllByLabelText('イベントを下へ移動')
    expect(ups[0]).toBeDisabled()
    expect(downs[2]).toBeDisabled()
    fireEvent.click(downs[0])
    expect(labels()).toEqual(['B', 'A', 'C'])
    fireEvent.click(screen.getAllByLabelText('イベントを削除')[1])
    expect(labels()).toEqual(['B', 'C'])
  })

  it('モバイルの「⋯」メニュー: 上へ/下へ/削除。端の行は項目が無効', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const triggers = screen.getAllByLabelText('行の操作メニュー')
    expect(triggers).toHaveLength(3)
    expect(triggers[0].getAttribute('aria-haspopup')).toBe('menu')

    // 先頭行: 上へ移動は無効
    fireEvent.click(triggers[0])
    expect(screen.getByRole('menuitem', { name: '上へ移動' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: '下へ移動' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('menuitem', { name: '下へ移動' }))
    expect(labels()).toEqual(['B', 'A', 'C'])
    expect(screen.queryByRole('menu', { name: '行の操作' })).toBeNull()

    // 中央行を上へ
    fireEvent.click(screen.getAllByLabelText('行の操作メニュー')[1])
    fireEvent.click(screen.getByRole('menuitem', { name: '上へ移動' }))
    expect(labels()).toEqual(['A', 'B', 'C'])

    // 末尾行: 下へ移動は無効、削除できる
    fireEvent.click(screen.getAllByLabelText('行の操作メニュー')[2])
    expect(screen.getByRole('menuitem', { name: '下へ移動' })).toBeDisabled()
    fireEvent.click(screen.getByRole('menuitem', { name: 'この行を削除' }))
    expect(labels()).toEqual(['A', 'B'])
  })

  it('行メニューは Escape・外側クリックで閉じ、Escape ではトリガーへフォーカスが戻る', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const trigger = screen.getAllByLabelText('行の操作メニュー')[0]
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('menu', { name: '行の操作' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: '行の操作' })).toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)

    fireEvent.click(trigger)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu', { name: '行の操作' })).toBeNull()
  })

  it('行の＋ポップオーバーは Escape で閉じトリガーへ戻る', () => {
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const plus = screen.getAllByLabelText('このイベントの直後に挿入')[1]
    fireEvent.click(plus)
    expect(plus.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'イベントを挿入' })).toBeNull()
    expect(document.activeElement).toBe(plus)
  })

  it('各行はサイド別の左アクセントバーを持つ（攻撃=accent / 防御=warning / 共通=neutral）', () => {
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'incoming', moveName: null, crit: false })
    s.addEventAfter(null, { kind: 'painSplit', attackerHp: 100 })
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const rowOf = (text: RegExp) => screen.getByText(text).closest('.border-l-\\[3px\\]') as HTMLElement
    expect(rowOf(/^A$/).className).toContain('border-l-accent')
    expect(rowOf(/^攻撃側被ダメ$/).className).toContain('border-l-[var(--warning)]')
    expect(rowOf(/^↺ 痛み分け$/).className).toContain('border-l-[var(--neutral)]')
  })

  it('インライン仕様ヒントが title ではなく本文に出る（痛み分け・みがわり・回復プリセット）', () => {
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'painSplit', attackerHp: 100 })
    s.addEventAfter(null, { kind: 'substitute', side: 'defender' })
    s.addEventAfter(null, { kind: 'defenderRecover', amount: 0, source: 'manual' })
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    expect(screen.getByText(/追跡中の攻撃側HP・防御側HPの合計を2等分/)).toBeTruthy()
    expect(screen.getByText(/HP1\/4以下・既に身代わりありは不発/)).toBeTruthy()
    expect(screen.getByText(/再生技の目安/)).toBeTruthy()
    // 1/3 1/2 2/3 プリセットが残っている
    const row = screen.getByText('防御側回復').closest('.border-l-\\[3px\\]') as HTMLElement
    const presets = within(row).getAllByRole('button').filter(b => /^(1\/3|1\/2|2\/3)/.test(b.textContent ?? ''))
    expect(presets).toHaveLength(3)
    act(() => { fireEvent.click(presets[1]) })
    const last = useProgressionStore.getState().events[useProgressionStore.getState().events.length - 1]
    expect(last).toMatchObject({ kind: 'defenderRecover', amount: Math.floor(DEFENDER_MAX_HP / 2) })
  })
})
