import { describe, it, expect } from 'vitest'
import {
  executeDamageCalculation,
  prepareMoveForCalculation,
} from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import {
  isShellSideArmPhysical,
  resolveShellSideArm,
  resolveShellSideArmCategory,
} from '@/domain/calculators/ShellSideArm'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { createSpDistribution } from '@/domain/models/StatPoints'
import type { MoveData } from '@/domain/models/Move'
import type { ComputedStats } from '@/domain/models/Pokemon'
import { makeIsContactAttack } from '@/presentation/hooks/isContactAttack'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'

const NO_FLAGS: MoveData['flags'] = {
  contact: false, sound: false, bullet: false, pulse: false,
  punch: false, bite: false, slice: false,
}

const shellSideArm: MoveData = {
  name: 'シェルアームズ', nameEn: 'Shell Side Arm', type: 'どく', category: '特殊', power: 90,
  accuracy: 100, pp: 16, priority: 0, flags: { ...NO_FLAGS }, special: 'shell-side-arm',
  hasSecondaryEffect: true,
}
/** 参照用: 特殊タグなしの同威力どく技（物理・接触 / 特殊） */
const refPhysical: MoveData = { ...shellSideArm, special: null, category: '物理', flags: { ...NO_FLAGS, contact: true } }
const refSpecial: MoveData = { ...shellSideArm, special: null }

const stats = (atk: number, def: number, spa: number, spd: number): ComputedStats =>
  ({ hp: 100, atk, def, spa, spd, spe: 100 })

describe('resolveShellSideArmCategory（Showdown shellsidearm.onModifyMove）', () => {
  it('物理の方が大きいと物理', () => {
    expect(resolveShellSideArmCategory(stats(150, 0, 100, 0), stats(0, 100, 0, 100))).toBe('物理')
    // 特殊側の防御が高ければ、攻撃側 A=C でも物理
    expect(resolveShellSideArmCategory(stats(100, 0, 100, 0), stats(0, 80, 0, 160))).toBe('物理')
  })

  it('特殊の方が大きいと特殊', () => {
    expect(resolveShellSideArmCategory(stats(100, 0, 150, 0), stats(0, 100, 0, 100))).toBe('特殊')
  })

  it('同値（切り捨て後）は特殊（本家はランダム）', () => {
    expect(resolveShellSideArmCategory(stats(100, 0, 100, 0), stats(0, 100, 0, 100))).toBe('特殊')
    // floor(floor(1980×101/100)/50) = floor(1999/50) = 39 = floor(1980/50) → 同値扱い
    expect(resolveShellSideArmCategory(stats(101, 0, 100, 0), stats(0, 100, 0, 100))).toBe('特殊')
  })

  it('resolveShellSideArm: 物理化すると接触技になり、他の技・解決済みの技はそのまま', () => {
    const physical = resolveShellSideArm(shellSideArm, stats(200, 0, 100, 0), stats(0, 100, 0, 100))
    expect(physical.category).toBe('物理')
    expect(physical.flags.contact).toBe(true)
    expect(isShellSideArmPhysical(physical)).toBe(true)
    expect(resolveShellSideArm(shellSideArm, stats(100, 0, 200, 0), stats(0, 100, 0, 100))).toBe(shellSideArm)
    expect(resolveShellSideArm(refSpecial, stats(200, 0, 100, 0), stats(0, 100, 0, 100))).toBe(refSpecial)
    // 解決済み（物理）なら防御ランクが変わっても再判定しない
    expect(resolveShellSideArm(physical, stats(100, 0, 200, 0), stats(0, 100, 0, 100))).toBe(physical)
  })
})

describe('シェルアームズ: ユースケース層で分類を解決する', () => {
  const attacker: PokemonBattleState = {
    baseStats: { hp: 95, atk: 100, def: 95, spa: 100, spd: 95, spe: 30 },
    types: ['どく', 'みず'],
    sp: createSpDistribution({ atk: 32, spa: 32 }),
    abilityName: 'ちどりあし',
    itemName: null,
    ranks: {},
    status: null,
  }
  // B が低く D が高い相手 → 物理化
  const lowDef: PokemonBattleState = {
    baseStats: { hp: 100, atk: 100, def: 60, spa: 100, spd: 140, spe: 100 },
    types: ['ノーマル'],
    sp: createSpDistribution({}),
    abilityName: 'マイペース',
    itemName: null,
    ranks: {},
    status: null,
  }
  // D が低い相手 → 特殊のまま
  const lowSpd: PokemonBattleState = { ...lowDef, baseStats: { ...lowDef.baseStats, def: 140, spd: 60 } }
  const field = createDefaultBattleField()
  const run = (move: MoveData, a: PokemonBattleState, d: PokemonBattleState, f = field) =>
    Array.from(executeDamageCalculation({ attacker: a, defender: d, move, field: f }).rolls)

  it('B が低い相手には物理（接触）技として計算される', () => {
    expect(prepareMoveForCalculation(shellSideArm, attacker, lowDef).category).toBe('物理')
    expect(run(shellSideArm, attacker, lowDef)).toEqual(run(refPhysical, attacker, lowDef))
  })

  it('D が低い相手には特殊技のまま', () => {
    expect(prepareMoveForCalculation(shellSideArm, attacker, lowSpd)).toBe(shellSideArm)
    expect(run(shellSideArm, attacker, lowSpd)).toEqual(run(refSpecial, attacker, lowSpd))
  })

  it('ランク補正込みで判定する（相手の B+2 で特殊に戻る）', () => {
    const boosted = { ...lowDef, ranks: { def: 2 } }
    expect(prepareMoveForCalculation(shellSideArm, attacker, boosted).category).toBe('特殊')
  })

  it('物理化した場合、やけど半減・リフレクター・かたいツメ が物理/接触として効く', () => {
    const burned = { ...attacker, status: 'やけど' as const }
    expect(run(shellSideArm, burned, lowDef)).toEqual(run(refPhysical, burned, lowDef))
    expect(run(shellSideArm, burned, lowDef)).not.toEqual(run(shellSideArm, attacker, lowDef))

    const reflect = { ...field, isReflect: true }
    expect(run(shellSideArm, attacker, lowDef, reflect)).toEqual(run(refPhysical, attacker, lowDef, reflect))
    expect(run(shellSideArm, attacker, lowDef, reflect)).not.toEqual(run(shellSideArm, attacker, lowDef))

    const toughClaws = { ...attacker, abilityName: 'かたいツメ' }
    expect(run(shellSideArm, toughClaws, lowDef)).toEqual(run(refPhysical, toughClaws, lowDef))
    expect(run(shellSideArm, toughClaws, lowDef)).not.toEqual(run(shellSideArm, attacker, lowDef))
  })

  it('急所時も判定は急所前のランクで行う（判定結果が変わらない）', () => {
    const crit = executeDamageCalculation({
      attacker, defender: { ...lowDef, ranks: { def: 1 } }, move: shellSideArm, field, isCritical: true,
    })
    const ref = executeDamageCalculation({
      attacker, defender: { ...lowDef, ranks: { def: 1 } },
      move: prepareMoveForCalculation(shellSideArm, attacker, { ...lowDef, ranks: { def: 1 } }),
      field, isCritical: true,
    })
    expect(Array.from(crit.rolls)).toEqual(Array.from(ref.rolls))
  })
})

describe('makeIsContactAttack: 加算時に解決した接触判定を優先する', () => {
  it('attack イベントの contact が技データより優先される', () => {
    const events = [
      { kind: 'attack', id: 'a1', moveName: 'シェルアームズ', contact: true },
      { kind: 'attack', id: 'a2', moveName: 'シェルアームズ' },
      { kind: 'attack', id: 'a3', moveName: 'とっしん', contact: false },
    ] as unknown as ProgressionEvent[]
    const f = makeIsContactAttack(events)
    expect(f('a1')).toBe(true)
    expect(f('a3')).toBe(false)
  })
})
