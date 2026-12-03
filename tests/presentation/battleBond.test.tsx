import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { PokemonPanel } from '@/presentation/components/pokemon/PokemonPanel'
import { snapshotLiveState, restoreState, clonePokemonSnapshot } from '@/presentation/store/sessionSnapshot'
import { normalizeBuildSnapshot } from '@/presentation/store/buildLibraryStore'
import { executeDamageCalculation, type PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import type { MoveData } from '@/domain/models/Move'

const GRENINJA = 658
const GRENINJA_BOND = 10116
const BOND = 'きずなへんげ'
const TOGGLE_LABEL = /きずなへんげ発動（A・C・S \+1）/

afterEach(() => {
  cleanup()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
})

const atk = () => useAttackerStore.getState()

function setupBond() {
  atk().setPokemon(GRENINJA_BOND)
}

function AttackerPanel() {
  const store = useAttackerStore()
  return <PokemonPanel store={store} label="攻撃側" />
}

describe('きずなへんげ: ランク ±1 トグル', () => {
  it('ON で A/C/S が +1、B/D は不変', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    const { ranks, battleBondTriggered } = atk()
    expect(battleBondTriggered).toBe(true)
    expect(ranks).toMatchObject({ atk: 1, spa: 1, spe: 1, def: 0, spd: 0 })
  })

  it('OFF で元に戻る。二重 ON は 1 回分のみ', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    atk().setBattleBondTriggered(true)
    expect(atk().ranks.atk).toBe(1)
    atk().setBattleBondTriggered(false)
    atk().setBattleBondTriggered(false)
    expect(atk().ranks).toMatchObject({ atk: 0, spa: 0, spe: 0 })
    expect(atk().battleBondTriggered).toBe(false)
  })

  it('+6 で ON → OFF しても +6 に戻る（加算した分だけ引く）', () => {
    setupBond()
    atk().setRank('atk', 6)
    atk().setRank('spa', 5)
    atk().setBattleBondTriggered(true)
    expect(atk().ranks).toMatchObject({ atk: 6, spa: 6, spe: 1 })
    atk().setBattleBondTriggered(false)
    expect(atk().ranks).toMatchObject({ atk: 6, spa: 5, spe: 0 })
  })

  it('setPokemon でフラグとランクがリセットされる', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    atk().setPokemon(GRENINJA_BOND)
    expect(atk().battleBondTriggered).toBe(false)
    expect(atk().ranks.atk).toBe(0)
    atk().setBattleBondTriggered(true)
    atk().reset()
    expect(atk().battleBondTriggered).toBe(false)
  })

  it('きずなへんげ以外の特性へ変更すると解除され +1 も戻る', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    atk().setAbility('げきりゅう')
    expect(atk().battleBondTriggered).toBe(false)
    expect(atk().ranks).toMatchObject({ atk: 0, spa: 0, spe: 0 })
  })

  it('メガシンカしてもフラグとランクは維持される', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    atk().setMega(true)
    expect(atk().isMega).toBe(true)
    expect(atk().battleBondTriggered).toBe(true)
    expect(atk().ranks).toMatchObject({ atk: 1, spa: 1, spe: 1 })
    atk().setMega(false)
    expect(atk().battleBondTriggered).toBe(true)
    expect(atk().ranks.spe).toBe(1)
  })
})

describe('きずなへんげ: メガ解決・スナップショット・個体登録', () => {
  it('ゲッコウガ(きずなへんげ) もメガゲッコウガを選べる（メガ側は basePokemonId=658 のまま）', () => {
    const megas = PokemonRepository.getMegasByBaseId(GRENINJA_BOND)
    expect(megas.map(m => m.name)).toEqual(['メガゲッコウガ'])
    expect(PokemonRepository.getMegasByBaseId(GRENINJA).map(m => m.key))
      .toEqual(megas.map(m => m.key))
    setupBond()
    expect(atk().canMega).toBe(true)
    atk().setMega(true)
    expect(atk().megaKey).toBe('mega-greninja')
    expect(atk().baseStats.atk).toBeGreaterThan(95)
  })

  it('スナップショット → 復元でフラグとランクが保たれる（メガ解決後も）', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    atk().setMega(true)
    const snap = snapshotLiveState()
    atk().reset()
    restoreState(snap)
    expect(atk().battleBondTriggered).toBe(true)
    expect(atk().isMega).toBe(true)
    expect(atk().megaKey).toBe('mega-greninja')
    expect(atk().ranks).toMatchObject({ atk: 1, spa: 1, spe: 1 })
    atk().setBattleBondTriggered(false)
    expect(atk().ranks).toMatchObject({ atk: 0, spa: 0, spe: 0 })
  })

  it('旧スナップショット（フィールドなし）は未発動として復元される', () => {
    setupBond()
    const legacy = { ...snapshotLiveState().attacker } as Record<string, unknown>
    delete legacy.battleBondTriggered
    delete legacy.battleBondApplied
    const cloned = clonePokemonSnapshot(legacy as unknown as ReturnType<typeof snapshotLiveState>['attacker'])
    expect(cloned.battleBondTriggered).toBe(false)
    expect(cloned.battleBondApplied).toEqual({ atk: 0, spa: 0, spe: 0 })
  })

  it('個体登録の正規化では未発動に戻る', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    const normalized = normalizeBuildSnapshot(snapshotLiveState().attacker)
    expect(normalized.battleBondTriggered).toBe(false)
    expect(normalized.ranks.atk).toBe(0)
  })
})

describe('きずなへんげ: トグル表示', () => {
  it('ゲッコウガ(きずなへんげ) では攻守どちらのパネルにも表示され、押すとランクが上がる', () => {
    setupBond()
    render(<AttackerPanel />)
    const button = screen.getByRole('button', { name: TOGGLE_LABEL })
    expect(button.getAttribute('title')).toBe('相手を技で倒した後。攻撃・特攻・素早さが 1 段階上昇（1 試合に 1 回）')
    fireEvent.click(button)
    expect(atk().battleBondTriggered).toBe(true)
    expect(atk().ranks.spe).toBe(1)
    expect(screen.getByRole('button', { name: /✓ きずなへんげ発動/ })).toBeTruthy()

    cleanup()
    useDefenderStore.getState().setPokemon(GRENINJA_BOND)
    function DefenderPanel() {
      const store = useDefenderStore()
      return <PokemonPanel store={store} label="防御側" />
    }
    render(<DefenderPanel />)
    expect(screen.getByRole('button', { name: TOGGLE_LABEL })).toBeTruthy()
  })

  it('メガシンカ後（特性がへんげんじざいに変わっても）表示が残る', () => {
    setupBond()
    atk().setMega(true)
    expect(atk().effectiveAbility).not.toBe(BOND)
    render(<AttackerPanel />)
    expect(screen.getByRole('button', { name: TOGGLE_LABEL })).toBeTruthy()
  })

  it('通常のゲッコウガ（へんげんじざい）には表示されない', () => {
    atk().setPokemon(GRENINJA)
    atk().setAbility('へんげんじざい')
    render(<AttackerPanel />)
    expect(screen.queryByRole('button', { name: TOGGLE_LABEL })).toBeNull()
  })
})

describe('きずなへんげ: ダメージ計算への反映', () => {
  it('トグル後のストアのランクが、手組みの +1 ランク状態と同じロールになる', () => {
    setupBond()
    atk().setBattleBondTriggered(true)
    const rec = PokemonRepository.findById(GRENINJA_BOND)!
    const defRec = PokemonRepository.getAll().find(p => p.name === 'ハピナス')!
    const move = MoveRepository.findByName('ハイドロポンプ') as unknown as MoveData
    const field = createDefaultBattleField()
    const base: PokemonBattleState = {
      baseStats: rec.baseStats,
      types: rec.types as PokemonBattleState['types'],
      sp: atk().sp,
      abilityName: BOND,
      itemName: null,
      ranks: {},
      status: null,
    }
    const defender: PokemonBattleState = {
      baseStats: defRec.baseStats,
      types: defRec.types as PokemonBattleState['types'],
      sp: useDefenderStore.getState().sp,
      abilityName: 'しぜんかいふく',
      itemName: null,
      ranks: {},
      status: null,
    }
    const calc = (ranks: PokemonBattleState['ranks']) =>
      Array.from(executeDamageCalculation({ attacker: { ...base, ranks }, defender, move, field }).rolls)
    const viaStore = calc(atk().ranks)
    expect(viaStore).toEqual(calc({ atk: 1, spa: 1, spe: 1 }))
    expect(viaStore).not.toEqual(calc({}))
  })
})
