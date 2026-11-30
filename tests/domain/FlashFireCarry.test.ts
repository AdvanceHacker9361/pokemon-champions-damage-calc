import { describe, it, expect } from 'vitest'
import { calculateDamage, isFlashFireBoostActive } from '@/domain/calculators/DamageCalculator'
import type { DamageCalcInput } from '@/domain/calculators/DamageCalculator'
import type { MoveData } from '@/domain/models/Move'
import { createDefaultBattleField } from '@/domain/models/BattleField'

const NO_FLAGS: MoveData['flags'] = {
  contact: false, sound: false, bullet: false, pulse: false,
  punch: false, bite: false, slice: false,
}

function makeMove(name: string, type: MoveData['type'], category: '物理' | '特殊', power: number): MoveData {
  return {
    name, nameEn: name, type, category, power,
    accuracy: 100, pp: 16, priority: 0, flags: { ...NO_FLAGS }, special: null,
  }
}

const fireSpecial = makeMove('かえんほうしゃ', 'ほのお', '特殊', 90)
const firePhysical = makeMove('ほのおのパンチ', 'ほのお', '物理', 75)
const waterMove = makeMove('なみのり', 'みず', '特殊', 90)

const baseInput: Omit<DamageCalcInput, 'move'> = {
  attackerStats: { hp: 166, atk: 110, def: 126, spa: 150, spd: 126, spe: 97 },
  attackerTypes: ['ほのお', 'はがね'],
  attackerAbility: 'みずがため',
  attackerItem: null,
  attackerStatus: null,
  attackerRankModifiers: {},
  attackerWeight: 430,
  defenderStats: { hp: 190, atk: 120, def: 130, spa: 120, spd: 130, spe: 100 },
  defenderTypes: ['ノーマル'],
  defenderAbility: 'マイペース',
  defenderItem: null,
  defenderStatus: null,
  defenderWeight: 50,
  field: createDefaultBattleField(),
}

function dmg(overrides: Partial<DamageCalcInput> & { move: MoveData }) {
  return calculateDamage({ ...baseInput, ...overrides })
}

describe('もらいび: ほのお威力アップ状態の引き継ぎ（attackerFlashFireBoosted）', () => {
  it.each([fireSpecial, firePhysical])('引き継ぎフラグは発動中のもらいびと同じロールになる（%s）', (move) => {
    const activated = dmg({ move, attackerAbility: 'もらいび', attackerAbilityActivated: true })
    const carried = dmg({ move, attackerAbility: 'みずがため', attackerFlashFireBoosted: true })
    expect(carried.rolls).toEqual(activated.rolls)
    // 引き継ぎなし（メガ特性のみ）より強い
    expect(carried.max).toBeGreaterThan(dmg({ move }).max)
  })

  it('ほのお以外の技には乗らない', () => {
    const base = dmg({ move: waterMove })
    expect(dmg({ move: waterMove, attackerFlashFireBoosted: true }).rolls).toEqual(base.rolls)
  })

  it('もらいび発動中と引き継ぎフラグが両方立っても ×1.5 は 1 回だけ', () => {
    const activated = dmg({ move: fireSpecial, attackerAbility: 'もらいび', attackerAbilityActivated: true })
    const both = dmg({
      move: fireSpecial, attackerAbility: 'もらいび', attackerAbilityActivated: true, attackerFlashFireBoosted: true,
    })
    expect(both.rolls).toEqual(activated.rolls)
  })

  it('フラグが false / 未指定なら変化しない', () => {
    const base = dmg({ move: fireSpecial })
    expect(dmg({ move: fireSpecial, attackerFlashFireBoosted: false }).rolls).toEqual(base.rolls)
  })

  it('isFlashFireBoostActive の判定', () => {
    expect(isFlashFireBoostActive('もらいび', true, undefined)).toBe(true)
    expect(isFlashFireBoostActive('もらいび', false, undefined)).toBe(false)
    expect(isFlashFireBoostActive('みずがため', true, undefined)).toBe(false)
    expect(isFlashFireBoostActive('みずがため', false, true)).toBe(true)
  })
})
