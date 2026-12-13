import { describe, it, expect, beforeEach } from 'vitest'
import { applyTypeLoss, hasTypeLoss, TYPE_LOSS_MOVES } from '@/domain/calculators/TypeLoss'
import { executeDamageCalculation } from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { snapshotLiveState, restoreState } from '@/presentation/store/sessionSnapshot'
import type { TypeName, BaseStats } from '@/domain/models/Pokemon'

describe('applyTypeLoss', () => {
  it('何も失っていなければ同じ参照を返す', () => {
    const t: TypeName[] = ['ほのお', 'ひこう']
    expect(applyTypeLoss(t, {})).toBe(t)
    expect(applyTypeLoss(t, { doubleShocked: true })).toBe(t)
    expect(hasTypeLoss({})).toBe(false)
    expect(hasTypeLoss({ burnedUp: true })).toBe(true)
  })

  it('はねやすめ: ひこう を失う。ひこう単タイプは ノーマル', () => {
    expect(applyTypeLoss(['ドラゴン', 'ひこう'], { roostActive: true })).toEqual(['ドラゴン'])
    expect(applyTypeLoss(['ひこう'], { roostActive: true })).toEqual(['ノーマル'])
    expect(applyTypeLoss(['みず'], { roostActive: true })).toEqual(['みず'])
  })

  it('もえつきる / でんこうそうげき: 該当タイプを失い、単タイプはタイプなし', () => {
    expect(applyTypeLoss(['ほのお', 'いわ'], { burnedUp: true })).toEqual(['いわ'])
    expect(applyTypeLoss(['ほのお'], { burnedUp: true })).toEqual([])
    expect(applyTypeLoss(['でんき', 'かくとう'], { doubleShocked: true })).toEqual(['かくとう'])
    expect(applyTypeLoss(['でんき'], { doubleShocked: true })).toEqual([])
  })

  it('ほのお/ひこう が もえつきる → はねやすめ で完全なタイプなし（ノーマルにならない）', () => {
    expect(applyTypeLoss(['ほのお', 'ひこう'], { burnedUp: true, roostActive: true })).toEqual([])
  })

  it('対象技の対応表', () => {
    expect(TYPE_LOSS_MOVES['もえつきる']).toBe('burnedUp')
    expect(TYPE_LOSS_MOVES['でんこうそうげき']).toBe('doubleShocked')
  })
})

function state(name: string, over: Partial<PokemonBattleState> = {}): PokemonBattleState {
  const p = PokemonRepository.findByName(name)!
  return {
    baseStats: p.baseStats as BaseStats,
    types: p.types as TypeName[],
    sp: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    statNatures: { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 } as PokemonBattleState['statNatures'],
    abilityName: 'なし',
    itemName: null,
    ranks: {},
    status: null,
    weight: p.weight,
    ...over,
  }
}
const FIELD = {
  weather: null, terrain: null, isReflect: false, isLightScreen: false, isAuroraVeil: false,
  isTrickRoom: false, isGravity: false,
} as Parameters<typeof executeDamageCalculation>[0]['field']

function dmg(attacker: PokemonBattleState, defender: PokemonBattleState, moveName: string) {
  return executeDamageCalculation({ attacker, defender, move: MoveRepository.findByName(moveName)!, field: FIELD })
}

describe('タイプ消失のダメージ計算への反映', () => {
  it('はねやすめ中のカイリューには じしん が当たり、こおり技は 4倍 → 2倍になる', () => {
    const atk = state('ガブリアス')
    const dnite = state('カイリュー')
    const roosted = { ...dnite, types: applyTypeLoss(dnite.types, { roostActive: true }) }
    expect(dmg(atk, dnite, 'じしん').max).toBe(0)
    expect(dmg(atk, roosted, 'じしん').max).toBeGreaterThan(0)
    const ice = dmg(atk, dnite, 'れいとうビーム')
    const iceRoost = dmg(atk, roosted, 'れいとうビーム')
    expect(ice.max / iceRoost.max).toBeCloseTo(2, 1)
  })

  it('ふゆう持ちは はねやすめ中でも じめん技が当たらない', () => {
    const atk = state('ガブリアス')
    const dnite = state('カイリュー', { abilityName: 'ふゆう' })
    const roosted = { ...dnite, types: applyTypeLoss(dnite.types, { roostActive: true }) }
    expect(dmg(atk, roosted, 'じしん').max).toBe(0)
  })

  it('もえつきる後の ほのお単タイプ はタイプなし: みず技が等倍、ほのお技のタイプ一致が消える', () => {
    const fire = state('ウインディ')
    const burned = { ...fire, types: applyTypeLoss(fire.types, { burnedUp: true }) }
    expect(burned.types).toEqual([])
    const water = state('ガブリアス')
    expect(dmg(water, fire, 'なみのり').max / dmg(water, burned, 'なみのり').max).toBeCloseTo(2, 1)
    const stab = dmg(fire, water, 'かえんほうしゃ').max
    const noStab = dmg(burned, water, 'かえんほうしゃ').max
    expect(noStab).toBeLessThan(stab)
    expect(stab / noStab).toBeGreaterThan(1.4)
  })

  it('でんこうそうげき後は じめん技が等倍になる', () => {
    const elec = state('ライチュウ')
    const shocked = { ...elec, types: applyTypeLoss(elec.types, { doubleShocked: true }) }
    const atk = state('ガブリアス')
    expect(dmg(atk, elec, 'じしん').max / dmg(atk, shocked, 'じしん').max).toBeCloseTo(2, 1)
  })
})

describe('pokemonStore のタイプ消失トグル', () => {
  const id = (name: string) => PokemonRepository.findByName(name)!.id
  beforeEach(() => {
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('ON で types から消え、OFF で元に戻る', () => {
    const s = () => useDefenderStore.getState()
    s().setPokemon(id('カイリュー'))
    expect(s().types).toEqual(['ドラゴン', 'ひこう'])
    s().setTypeLoss('roostActive', true)
    expect(s().types).toEqual(['ドラゴン'])
    s().setTypeLoss('roostActive', false)
    expect(s().types).toEqual(['ドラゴン', 'ひこう'])
  })

  it('ポケモンを変えるとリセットされる', () => {
    const s = () => useAttackerStore.getState()
    s().setPokemon(id('ウインディ'))
    s().setTypeLoss('burnedUp', true)
    expect(s().types).toEqual([])
    s().setPokemon(id('ライチュウ'))
    expect(s().burnedUp).toBe(false)
    expect(s().types).toEqual(['でんき'])
  })

  it('メガシンカで もえつきる の消失は元に戻り、はねやすめ中は維持される', () => {
    const s = () => useAttackerStore.getState()
    s().setPokemon(id('リザードン'))
    s().setTypeLoss('burnedUp', true)
    s().setTypeLoss('roostActive', true)
    expect(s().types).toEqual([])
    s().setMega(true)
    expect(s().burnedUp).toBe(false)
    expect(s().roostActive).toBe(true)
    expect(s().types).not.toContain('ひこう')
    expect(s().types).toContain('ほのお')
  })

  it('タブのスナップショット復元後も消失状態が保たれる', () => {
    const s = () => useDefenderStore.getState()
    s().setPokemon(id('カイリュー'))
    s().setTypeLoss('roostActive', true)
    const snap = snapshotLiveState()
    s().setTypeLoss('roostActive', false)
    restoreState(snap)
    expect(s().roostActive).toBe(true)
    expect(s().types).toEqual(['ドラゴン'])
  })
})
