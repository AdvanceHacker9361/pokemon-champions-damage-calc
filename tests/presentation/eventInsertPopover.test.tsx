import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { computePopoverPosition } from '@/presentation/components/results/popover'
import { EventInsertPopover } from '@/presentation/components/results/EventInsertMenu'
import { QuickAddBar } from '@/presentation/components/results/QuickAddBar'
import { INSERT_EVENT_ACTIONS, type InsertEventCtx } from '@/presentation/components/results/eventInsertActions'

const VIEWPORT = { width: 1000, height: 800 }
const ALL_CTX: InsertEventCtx = {
  attackerCanMega: true, defenderCanMega: true, hasAttackerBerry: true, hasDefenderBerry: true,
}

function rect(left: number, top: number, w = 32, h = 28) {
  return { left, top, right: left + w, bottom: top + h }
}

describe('computePopoverPosition', () => {
  it('下に十分な空きがあれば下方向（top = bottom + 6）', () => {
    const pos = computePopoverPosition(rect(100, 100), VIEWPORT, 232)
    expect(pos).toEqual({ left: 100, top: 134, placement: 'below' })
  })

  it('下の空きが280px未満で上のほうが広ければ上方向へ反転（bottom = innerHeight - top + 6）', () => {
    const pos = computePopoverPosition(rect(100, 700), VIEWPORT, 232)
    expect(pos.placement).toBe('above')
    expect(pos.bottom).toBe(800 - 700 + 6)
    expect(pos.top).toBeUndefined()
  })

  it('下が狭くても上がもっと狭ければ下方向のまま', () => {
    const small = { width: 1000, height: 200 }
    const pos = computePopoverPosition(rect(100, 60), small, 232)
    expect(pos.placement).toBe('below')
  })

  it('下の空きがちょうど280pxなら反転しない', () => {
    // bottom = 520 → spaceBelow = 280
    const pos = computePopoverPosition({ left: 0, right: 10, top: 500, bottom: 520 }, VIEWPORT, 232)
    expect(pos.placement).toBe('below')
  })

  it('右端のはみ出しを補正（innerWidth - width - 12）し、左は最低8px', () => {
    expect(computePopoverPosition(rect(950, 100), VIEWPORT, 232).left).toBe(1000 - 232 - 12)
    expect(computePopoverPosition(rect(-40, 100), VIEWPORT, 232).left).toBe(8)
  })
})

describe('EventInsertPopover の描画', () => {
  afterEach(() => cleanup())

  function mountAt(anchorRect: { top: number; bottom: number; left: number; right: number }) {
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    const button = document.createElement('button')
    document.body.appendChild(button)
    button.getBoundingClientRect = () => ({ ...anchorRect, x: anchorRect.left, y: anchorRect.top, width: 32, height: 28, toJSON: () => ({}) })
    const anchor = createRef<HTMLElement>() as { current: HTMLElement | null }
    anchor.current = button
    render(<EventInsertPopover ctx={ALL_CTX} anchor={anchor} onSelect={() => {}} onClose={() => {}} />)
    return button
  }

  it('画面下部では上方向へ開き、スクロール可能な最大高さ指定を持つ', () => {
    const btn = mountAt({ left: 100, right: 132, top: 740, bottom: 768 })
    const menu = screen.getByRole('menu', { name: 'イベントを挿入' })
    expect(menu.getAttribute('data-placement')).toBe('above')
    expect(menu.style.bottom).toBe(`${800 - 740 + 6}px`)
    expect(menu.className).toContain('max-h-[min(22rem,65vh)]')
    expect(menu.className).toContain('overflow-y-auto')
    expect(menu.className).toContain('overscroll-contain')
    btn.remove()
  })

  it('上部では下方向へ開く', () => {
    const btn = mountAt({ left: 100, right: 132, top: 50, bottom: 78 })
    const menu = screen.getByRole('menu', { name: 'イベントを挿入' })
    expect(menu.getAttribute('data-placement')).toBe('below')
    expect(menu.style.top).toBe('84px')
    btn.remove()
  })
})

describe('QuickAddBar', () => {
  afterEach(() => cleanup())

  it('頻出4ボタンが直接並び、押すと対応キーで onSelect が呼ばれる', () => {
    const picked: string[] = []
    render(<QuickAddBar ctx={ALL_CTX} onSelect={k => picked.push(k)} />)
    fireEvent.click(screen.getByRole('button', { name: '＋被ダメ' }))
    fireEvent.click(screen.getByRole('button', { name: '＋防御側回復' }))
    fireEvent.click(screen.getByRole('button', { name: '＋定数ダメ' }))
    fireEvent.click(screen.getByRole('button', { name: '＋様子見/積み' }))
    expect(picked).toEqual(['incoming', 'defenderRecover', 'defenderConst', 'setupTurn-attacker'])
  })

  it('「＋その他」は aria-haspopup/expanded を持ち、全14アクションが選べる', () => {
    const picked: string[] = []
    render(<QuickAddBar ctx={ALL_CTX} onSelect={k => picked.push(k)} />)
    const more = screen.getByRole('button', { name: /＋その他/ })
    expect(more.getAttribute('aria-haspopup')).toBe('menu')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    for (const action of INSERT_EVENT_ACTIONS) {
      fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
      expect(screen.getByRole('button', { name: /＋その他/ }).getAttribute('aria-expanded')).toBe('true')
      fireEvent.click(screen.getByRole('menuitem', { name: action.label }))
      expect(screen.queryByRole('menu')).toBeNull()
    }
    expect(picked).toEqual(INSERT_EVENT_ACTIONS.map(a => a.key))
  })

  it('メガ不可なら メガ項目はメニューに存在しない／可なら出る', () => {
    const { rerender } = render(
      <QuickAddBar ctx={{ ...ALL_CTX, attackerCanMega: false, defenderCanMega: false }} onSelect={() => {}} />,
    )
    fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
    expect(screen.queryByRole('menuitem', { name: '＋攻撃側メガ' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: '＋防御側メガ' })).toBeNull()
    expect(screen.getByRole('menuitem', { name: '＋痛み分け' })).toBeTruthy()

    rerender(<QuickAddBar ctx={ALL_CTX} onSelect={() => {}} />)
    expect(screen.getByRole('menuitem', { name: '＋攻撃側メガ' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: '＋防御側メガ' })).toBeTruthy()
  })

  it('きのみ未設定のリサイクルは折りたたみ内（件数付き）に入り、それでも選べる', () => {
    const picked: string[] = []
    render(
      <QuickAddBar
        ctx={{ ...ALL_CTX, hasAttackerBerry: false, hasDefenderBerry: false }}
        onSelect={k => picked.push(k)}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
    const details = screen.getByRole('menu').querySelector('details')
    expect(details).not.toBeNull()
    expect(details!.textContent).toContain('条件未設定の項目を表示 (2)')
    expect(details!.querySelectorAll('[role="menuitem"]')).toHaveLength(2)
    // プライマリ一覧（details の外）にはリサイクルが無い
    const outside = Array.from(screen.getByRole('menu').querySelectorAll('[role="menuitem"]'))
      .filter(el => !details!.contains(el))
    expect(outside.some(el => el.textContent?.includes('リサイクル'))).toBe(false)
    fireEvent.click(screen.getByRole('menuitem', { name: '＋リサイクル（攻）', hidden: true }))
    expect(picked).toEqual(['rearmBerry-attacker'])
  })

  it('きのみ設定済みならリサイクルはプライマリに出て details は無い', () => {
    render(<QuickAddBar ctx={ALL_CTX} onSelect={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
    expect(screen.getByRole('menu').querySelector('details')).toBeNull()
    expect(screen.getByRole('menuitem', { name: '＋リサイクル（攻）' })).toBeTruthy()
  })

  it('Escape で閉じてトリガーへフォーカスが戻り、外側クリックでも閉じる', () => {
    render(<QuickAddBar ctx={ALL_CTX} onSelect={() => {}} />)
    const more = screen.getByRole('button', { name: /＋その他/ })
    fireEvent.click(more)
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('menuitem', { name: '＋攻撃側被ダメ' }), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(more)
    expect(more.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(more)
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
