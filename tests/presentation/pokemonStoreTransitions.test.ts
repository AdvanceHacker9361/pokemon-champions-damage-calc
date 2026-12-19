import { describe, expect, it } from 'vitest'
import {
  createInitialPokemonState, setPokemonPatch, clearSelectionPatch, resetPatch, COMMON_RESET_FIELDS,
} from '@/presentation/store/pokemon/resetPatches'
import { battleBondTogglePatch, NO_BATTLE_BOND_APPLIED } from '@/presentation/store/pokemon/battleBond'
import {
  megaTogglePatch, megaFormPatch, bladePatch, mightyPatch, typeLossPatch,
} from '@/presentation/store/pokemon/formTransitions'
import {
  abilityActivatedPatch, flashFireBoostedPatch, abilityActivatedFor,
} from '@/presentation/store/pokemon/abilityActivation'
import type { PokemonState } from '@/presentation/store/pokemon/types'

const HOUNDOOM = 229

function withPokemon(id: number, extra: Partial<PokemonState> = {}): PokemonState {
  const s = createInitialPokemonState()
  const patch = setPokemonPatch(s, id)
  if (!patch) throw new Error('pokemon not found')
  return { ...s, ...patch, ...extra }
}

describe('pokemonStore 純粋遷移', () => {
  it('setPokemon は存在しない id で null、COMMON_RESET_FIELDS を含む', () => {
    expect(setPokemonPatch(createInitialPokemonState(), -1)).toBeNull()
    const p = setPokemonPatch(createInitialPokemonState(), HOUNDOOM)
    expect(p).not.toBeNull()
    expect(p).toMatchObject({ pokemonId: HOUNDOOM, canMega: true, isMega: false, megaKey: null, status: null })
    expect(p?.battleBondApplied).toBe(NO_BATTLE_BOND_APPLIED)
    for (const k of Object.keys(COMMON_RESET_FIELDS)) expect(p).toHaveProperty(k)
  })

  it('setPokemon はメトロノーム所持時のみ倍率を維持', () => {
    const s = { ...createInitialPokemonState(), itemName: 'メトロノーム', metronomeMultiplier: 1.5 }
    expect(setPokemonPatch(s, HOUNDOOM)?.metronomeMultiplier).toBe(1.5)
    expect(setPokemonPatch({ ...s, itemName: null }, HOUNDOOM)?.metronomeMultiplier).toBe(1)
  })

  it('clear / reset のキー集合', () => {
    const c = clearSelectionPatch()
    const r = resetPatch()
    expect(c.pokemonId).toBeNull()
    expect(r.itemName).toBeNull()
    expect(c).not.toHaveProperty('itemName')
    expect(c).not.toHaveProperty('ranks')
    expect(r).toHaveProperty('ranks')
    expect(r).toHaveProperty('moves')
    expect(r.battleBondApplied).toBe(NO_BATTLE_BOND_APPLIED)
  })

  it('メガ ON/OFF: もえつきる等を解除し、もらいびを引き継ぐ', () => {
    const base = withPokemon(HOUNDOOM, { abilityName: 'もらいび', effectiveAbility: 'もらいび', flashFireBoosted: true, abilityActivated: true, burnedUp: true })
    const on = megaTogglePatch(base, true)
    expect(on).toMatchObject({ isMega: true, burnedUp: false, doubleShocked: false })
    expect(on?.effectiveAbility).not.toBe('もらいび')
    expect(on?.abilityActivated).toBe(false)
    const mega = { ...base, ...on } as PokemonState
    const off = megaTogglePatch(mega, false)
    expect(off).toMatchObject({ isMega: false, megaKey: null, effectiveAbility: 'もらいび', abilityActivated: true })
  })

  it('メガ不可・未選択は null', () => {
    expect(megaTogglePatch(createInitialPokemonState(), true)).toBeNull()
    expect(megaFormPatch(withPokemon(HOUNDOOM), 'x')).toBeNull()
    const mega = withPokemon(HOUNDOOM)
    const m = { ...mega, ...megaTogglePatch(mega, true) } as PokemonState
    expect(megaFormPatch(m, 'nonexistent')).toBeNull()
    expect(megaFormPatch(m, m.availableMegas[0].key)).toMatchObject({ megaKey: m.availableMegas[0].key })
  })

  it('ブレード/マイティ: 特性違いは null、入れ替えと復元', () => {
    const s = { ...createInitialPokemonState(), effectiveAbility: 'バトルスイッチ', baseStats: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6 } }
    expect(bladePatch({ ...s, effectiveAbility: 'なし' }, true)).toBeNull()
    expect(bladePatch(s, false)).toBeNull()
    expect(bladePatch(s, true)).toEqual({ isBlade: true, baseStats: { hp: 1, atk: 3, def: 2, spa: 5, spd: 4, spe: 6 } })
    const m = { ...createInitialPokemonState(), effectiveAbility: 'マイティチェンジ' }
    expect(mightyPatch(m, true)).toEqual({ isMighty: true, baseStats: { hp: 100, atk: 160, def: 97, spa: 106, spd: 87, spe: 100 } })
    expect(mightyPatch(m, false)).toBeNull()
    expect(mightyPatch({ ...m, isMighty: true }, false)).toBeNull() // pokemonId なし
  })

  it('setTypeLoss: 変化なしは空、変化ありは types を再計算', () => {
    const s = withPokemon(HOUNDOOM)
    expect(typeLossPatch(s, 'burnedUp', false)).toEqual({})
    const p = typeLossPatch(s, 'burnedUp', true)
    expect(p.burnedUp).toBe(true)
    expect(p.types).not.toContain('ほのお')
  })

  it('きずなへんげ: ON/OFF と +6 頭打ち、変化なしは空', () => {
    const s = createInitialPokemonState()
    expect(battleBondTogglePatch(s, false)).toEqual({})
    const on = battleBondTogglePatch({ ...s, ranks: { ...s.ranks, atk: 6, spe: 2 } }, true)
    expect(on.battleBondApplied).toEqual({ atk: 0, spa: 1, spe: 1 })
    expect(on.ranks).toMatchObject({ atk: 6, spa: 1, spe: 3 })
    const after = { ...s, ...on } as PokemonState
    const off = battleBondTogglePatch({ ...after, ranks: { ...after.ranks, spa: 4 } }, false)
    expect(off.ranks).toMatchObject({ atk: 6, spa: 3, spe: 2 })
    expect(off.battleBondApplied).toBe(NO_BATTLE_BOND_APPLIED)
  })

  it('もらいび同期パッチのキー集合', () => {
    expect(Object.keys(abilityActivatedPatch({ effectiveAbility: 'もらいび' }, true)).sort()).toEqual(['abilityActivated', 'flashFireBoosted'])
    expect(Object.keys(abilityActivatedPatch({ effectiveAbility: 'なし' }, true))).toEqual(['abilityActivated'])
    expect(Object.keys(flashFireBoostedPatch({ effectiveAbility: 'もらいび' }, true)).sort()).toEqual(['abilityActivated', 'flashFireBoosted'])
    expect(Object.keys(flashFireBoostedPatch({ effectiveAbility: 'なし' }, true))).toEqual(['flashFireBoosted'])
    expect(abilityActivatedFor('マルチスケイル', false)).toBe(true)
    expect(abilityActivatedFor('もらいび', false)).toBe(false)
  })
})
