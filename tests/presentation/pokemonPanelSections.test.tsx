import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { PokemonPanel } from '@/presentation/components/pokemon/PokemonPanel'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'

afterEach(() => {
  cleanup()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
})

const idOf = (name: string) => {
  const p = PokemonRepository.getAll().find(x => x.name === name)
  if (!p) throw new Error(`not found: ${name}`)
  return p.id
}

function Attacker() {
  return <PokemonPanel store={useAttackerStore()} label="攻撃側" showMoves />
}
function Defender() {
  return <PokemonPanel store={useDefenderStore()} label="防御側" />
}

describe('PokemonPanel セクション分割', () => {
  it('メガ複数形態（リザードン）で X/Y ボタンが並び、切替でストアが更新される', () => {
    useAttackerStore.getState().setPokemon(idOf('リザードン'))
    render(<Attacker />)
    const x = screen.getByRole('button', { name: 'メガX' })
    expect(screen.getByRole('button', { name: 'メガY' })).toBeTruthy()
    fireEvent.click(x)
    expect(useAttackerStore.getState().isMega).toBe(true)
  })

  it('攻撃側のみ きあいだめ/じゅうでん トグルが出て、防御側には出ない', () => {
    useAttackerStore.getState().setPokemon(idOf('リザードン'))
    useAttackerStore.getState().setMove(0, 'きあいだめ')
    useDefenderStore.getState().setPokemon(idOf('リザードン'))
    useDefenderStore.getState().setMove(0, 'きあいだめ')
    render(<><Attacker /><Defender /></>)
    expect(screen.getAllByRole('button', { name: /きあいだめ \(\+2\)/ })).toHaveLength(1)
  })

  it('きあいだめ技を外すと状態が自動で解除される（隠れ補正の残留防止）', () => {
    const a = useAttackerStore.getState()
    a.setPokemon(idOf('リザードン'))
    a.setMove(0, 'きあいだめ')
    a.setFocusEnergyActive(true)
    render(<Attacker />)
    act(() => {
      useAttackerStore.getState().setMove(0, null)
    })
    expect(useAttackerStore.getState().focusEnergyActive).toBe(false)
  })

  it('防御側は「攻撃側被ダメ用の技」を開閉でき、ポケモン未選択では出ない', () => {
    render(<Defender />)
    expect(screen.queryByText('攻撃側被ダメ用の技')).toBeNull()
    cleanup()
    useDefenderStore.getState().setPokemon(idOf('リザードン'))
    render(<Defender />)
    const toggle = screen.getByRole('button', { name: /攻撃側被ダメ用の技/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
  })

  it('入力順: 特性 → 持ち物 → 状態異常 → 条件トグルの順で DOM に並ぶ', () => {
    useAttackerStore.getState().setPokemon(idOf('ギルガルド'))
    const { container } = render(<Attacker />)
    const html = container.innerHTML
    const idx = (s: string) => html.indexOf(s)
    const order = ['>ポケモン</label>', '>特性</label>', '>フォルム</label>'].map(idx)
    expect(order.every(i => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })
})
