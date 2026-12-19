import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { AutoEffectGhostRow } from '@/presentation/components/results/AutoEffectGhostRow'
import { countAutoEffectItems } from '@/presentation/components/results/autoEffectCount'
import { DamageProgressionPanel } from '@/presentation/components/results/DamageProgressionPanel'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import type { AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import type { BerryGhostItem, SubstituteGhostItem } from '@/presentation/hooks/useBattleSequence'
import type { SeqStepSubstituteStats } from '@/domain/calculators/BattleSequenceCalc'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { TURN_END_ORDER } from '@/domain/models/PassiveEffect'
import {
  DEFENDER_MAX_HP, attackPayload, resetTimelineStores, setupPokemon,
} from './timelineTestUtils'

const passiveItem: AutoEventItem = {
  turn: 1, side: 'defender', kind: 'damage', label: 'すなあらし', amount: 11,
  effectId: 'e1', timing: 'turnEnd', order: TURN_END_ORDER.weather,
}
const recoverItem: AutoEventItem = {
  turn: 1, side: 'defender', kind: 'recover', label: 'たべのこし', amount: 12,
  effectId: 'e2', timing: 'turnEnd', order: TURN_END_ORDER.itemHeal,
}
const berryItem: BerryGhostItem = {
  side: 'defender', stepLabel: '与ダメ X', stepKind: 'attack',
  triggerProb: 0.684, cudProb: 0, healExpected: 31.3, rearmProb: 0, amount: 45, cudChew: false,
}
const emptyStats: SeqStepSubstituteStats = {
  upProb: 0, minHp: null, maxHp: null, createdProb: 0, failedProb: 0, failedExistingProb: 0,
  brokenProb: 0, hitProb: 0, bypassedProb: 0,
}
const subItem: SubstituteGhostItem = {
  side: 'defender', stepLabel: 'みがわり', stepKind: 'substitute',
  stats: { ...emptyStats, createdProb: 0.625, failedProb: 0.375 },
}

afterEach(() => cleanup())

describe('AutoEffectGhostRow', () => {
  it('3つのソースを1行にまとめ、各項目の情報を保持する', () => {
    render(
      <AutoEffectGhostRow
        passiveItems={[passiveItem, recoverItem]}
        berryItems={[berryItem]}
        substituteItems={[subItem]}
      />,
    )
    const rows = screen.getAllByLabelText('自動適用')
    expect(rows).toHaveLength(1)
    const text = rows[0].textContent ?? ''
    expect(text).toContain('自動')
    expect(text).toContain('T1末:')
    expect(text).toContain('すなあらし 防−11')
    expect(text).toContain('たべのこし 防+12')
    expect(text).toContain('🍒 オボン/混乱実（防御側）+45 ─ 発動 68.4%')
    expect(text).toContain('🛡 みがわり（防御側）: 作成 62.5% · 失敗 37.5%（HP不足）')
    // ・区切り
    expect(text).toContain('・')
    // きのみ・みがわりはグループとして識別できる
    expect(within(rows[0]).getByLabelText('きのみ発動')).toBeTruthy()
    expect(within(rows[0]).getByLabelText('みがわり')).toBeTruthy()
  })

  it('開始時の常時効果は「開始時:」、スロット見出しは passive が無いときのみ使う', () => {
    const { rerender } = render(
      <AutoEffectGhostRow passiveItems={[{ ...passiveItem, turn: 0 }]} berryItems={[]} substituteItems={[]} slotLabel="開始時" />,
    )
    expect(screen.getByLabelText('自動適用').textContent).toContain('開始時:')
    rerender(<AutoEffectGhostRow passiveItems={[]} berryItems={[berryItem]} substituteItems={[]} slotLabel="末尾" />)
    expect(screen.getByLabelText('自動適用').textContent).toContain('末尾:')
  })

  it('全部空なら null（何も描画しない）。みがわり項目が文言を持たない場合も空扱い', () => {
    const { container } = render(
      <AutoEffectGhostRow
        passiveItems={[]} berryItems={[]}
        substituteItems={[{ ...subItem, stats: emptyStats }]}
      />,
    )
    expect(container.innerHTML).toBe('')
    expect(countAutoEffectItems([], [], [{ ...subItem, stats: emptyStats }])).toBe(0)
  })

  it('「イベント化」は onPin があるときだけ。「即時」ボタンは存在しない', () => {
    const onPin = vi.fn()
    const { rerender } = render(
      <AutoEffectGhostRow passiveItems={[passiveItem]} berryItems={[]} substituteItems={[]} />,
    )
    expect(screen.queryByRole('button', { name: 'イベント化' })).toBeNull()
    expect(screen.queryByRole('button', { name: /即時/ })).toBeNull()

    rerender(<AutoEffectGhostRow passiveItems={[passiveItem]} berryItems={[]} substituteItems={[]} onPin={onPin} />)
    fireEvent.click(screen.getByRole('button', { name: 'イベント化' }))
    expect(onPin).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /即時/ })).toBeNull()
  })

  it('複数ステップにまたがるきのみ行はステップ名を併記する', () => {
    render(
      <AutoEffectGhostRow
        passiveItems={[]}
        berryItems={[berryItem, { ...berryItem, stepLabel: '与ダメ Y' }]}
        substituteItems={[]}
      />,
    )
    const text = screen.getByLabelText('自動適用').textContent ?? ''
    expect(text).toContain('@ 与ダメ X')
    expect(text).toContain('@ 与ダメ Y')
  })
})

describe('DamageProgressionPanel: 自動行の表示切替・すべてイベント化', () => {
  afterEach(() => { cleanup(); resetTimelineStores() })

  function seedWithPassives() {
    setupPokemon()
    const store = useProgressionStore.getState()
    store.addAttack(attackPayload('技A', Array.from({ length: 16 }, (_, i) => 55 + i), 3))
    store.addPassiveEffect({
      side: 'defender', kind: 'damage',
      amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
      timing: 'turnEnd', count: 'all', startTurn: 1,
      order: TURN_END_ORDER.weather, presetKey: 'sandstorm', label: 'すなあらし',
    })
    store.addPassiveEffect({
      side: 'defender', kind: 'recover',
      amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
      timing: 'turnEnd', count: 'all', startTurn: 1,
      order: TURN_END_ORDER.itemHeal, presetKey: 'leftovers', label: 'たべのこし',
    })
  }

  function measure() {
    return renderHook(() => useAccumulatedDamage(DEFENDER_MAX_HP)).result.current.combinedProb
  }

  it('自動行を隠すと各スロットの行は消え「自動効果 N件適用中」だけ残る。計算結果は不変', () => {
    seedWithPassives()
    const before = measure()
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const toggle = screen.getByRole('button', { name: /自動行/ })
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryAllByLabelText('自動適用').length).toBeGreaterThan(0)
    const n = screen.getAllByLabelText('自動適用').reduce((sum, el) => sum + (el.textContent?.match(/T\d+末:/g)?.length ?? 0), 0)
    expect(n).toBeGreaterThan(0)

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryAllByLabelText('自動適用')).toHaveLength(0)
    expect(screen.getByText(/自動効果 \d+件適用中/)).toBeTruthy()
    expect(useProgressionStore.getState().passiveEffects).toHaveLength(2)
    expect(measure()).toBe(before)

    fireEvent.click(screen.getByRole('button', { name: '表示' }))
    expect(screen.queryAllByLabelText('自動適用').length).toBeGreaterThan(0)
    expect(screen.queryByText(/自動効果 \d+件適用中/)).toBeNull()
  })

  it('「すべてイベント化」をクリックしても combinedProb は完全一致のまま、自動行は手動行になる', () => {
    seedWithPassives()
    const before = measure()
    expect(before).toBeGreaterThan(0)
    expect(before).toBeLessThan(1)

    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    act(() => { fireEvent.click(screen.getByRole('button', { name: /すべてイベント化/ })) })

    expect(useProgressionStore.getState().passiveEffects).toHaveLength(0)
    expect(useProgressionStore.getState().events.some(e => e.kind === 'defenderConst' && e.source === 'pinned')).toBe(true)
    expect(screen.queryAllByLabelText('自動適用')).toHaveLength(0)
    expect(measure()).toBe(before)
  })

  it('ヘルプ「?」は aria-expanded で開閉し、Escape・外側クリックで閉じ、イベント化の説明を含む', () => {
    setupPokemon()
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    const help = screen.getByRole('button', { name: 'イベント時系列の使い方' })
    expect(help.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(help)
    expect(help.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('dialog').textContent)
      .toContain('常時設定を解除し、各ターンの手動イベント行に変換します。数値は変わりません')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(help)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('空状態は破線の案内1つだけ（クイック追加は常に使える）', () => {
    setupPokemon()
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    expect(screen.getAllByText('技一覧の「+ 加算」または下の「クイック追加」から時系列を作成できます')).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'クイック追加' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '全クリア' })).toBeNull()
  })

  it('開始HP入力の aria-label を維持する', () => {
    setupPokemon()
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    expect(screen.getByLabelText('攻撃側開始HP')).toBeTruthy()
    expect(screen.getByLabelText('防御側開始HP')).toBeTruthy()
  })
})
