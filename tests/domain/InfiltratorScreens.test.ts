import { describe, it, expect } from 'vitest'
import { calculateDamage } from '@/domain/calculators/DamageCalculator'
import type { DamageCalcInput } from '@/domain/calculators/DamageCalculator'
import type { MoveData } from '@/domain/models/Move'
import { createDefaultBattleField } from '@/domain/models/BattleField'

const flags: MoveData['flags'] = {
  contact: false, sound: false, bullet: false, pulse: false,
  punch: false, bite: false, slice: false,
}
function mv(name: string, category: '物理' | '特殊'): MoveData {
  return {
    name, nameEn: name, type: 'ノーマル', category, power: 100, accuracy: 100,
    pp: 16, priority: 0, flags, special: null,
  }
}
const phys = mv('たいあたり', '物理')
const spec = mv('スイフトビーム', '特殊')

const base: Omit<DamageCalcInput, 'move'> = {
  attackerStats: { hp: 175, atk: 180, def: 120, spa: 180, spd: 120, spe: 130 },
  attackerTypes: ['むし'],
  attackerAbility: 'ちどりあし',
  attackerItem: null,
  attackerStatus: null,
  attackerRankModifiers: {},
  attackerWeight: 50,
  defenderStats: { hp: 190, atk: 120, def: 130, spa: 120, spd: 130, spe: 100 },
  defenderTypes: ['ノーマル'],
  defenderAbility: 'マイペース',
  defenderItem: null,
  defenderStatus: null,
  defenderWeight: 50,
  field: createDefaultBattleField(),
}
const withField = (patch: Partial<ReturnType<typeof createDefaultBattleField>>) =>
  ({ ...createDefaultBattleField(), ...patch })
const calc = (o: Partial<DamageCalcInput> & { move: MoveData }) =>
  calculateDamage({ ...base, ...o }).rolls

const cases = [
  ['リフレクター', phys, { isReflect: true }],
  ['ひかりのかべ', spec, { isLightScreen: true }],
  ['オーロラベール', phys, { isAuroraVeil: true }],
] as const

describe('すりぬけ: 壁無視', () => {
  for (const [label, move, patch] of cases) {
    it(`${label}: すりぬけは壁なしと同一`, () => {
      const off = calc({ move })
      expect(calc({ move, attackerAbility: 'すりぬけ', field: withField(patch) })).toEqual(off)
    })
    it(`${label}: 他特性は軽減を受ける`, () => {
      const off = calc({ move })
      const on = calc({ move, field: withField(patch) })
      expect(on).not.toEqual(off)
      expect(on[15]).toBeLessThan(off[15])
    })
    it(`${label}: すじがねいりは壁を無視しない`, () => {
      const on = calc({ move, field: withField(patch) })
      expect(calc({ move, attackerAbility: 'すじがねいり', field: withField(patch) })).toEqual(on)
    })
  }
})
