import { describe, expect, it } from 'vitest'
import { calculate, Generations, Move, Pokemon } from '@smogon/calc'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { emptyMoveInput, type MoveInput } from '@/domain/models/MoveInput'
import { createSpDistribution } from '@/domain/models/StatPoints'
import { runBattleSequence, type SeqEvent } from '@/domain/calculators/BattleSequenceCalc'
import { reflectRule } from '@/domain/calculators/FixedDamage'

const base: PokemonBattleState = {
  baseStats: { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
  types: ['エスパー'], abilityName: 'なし', itemName: null, sp: createSpDistribution(), ranks: {}, status: null,
}
function row(name: string, input: Partial<MoveInput> = {}, a: Partial<PokemonBattleState> = {},
  d: Partial<PokemonBattleState> = {}, power: number | null = null, field = createDefaultBattleField()) {
  return calculateMoveResults({
    attacker: { ...base, ...a, moves: [name, null, null, null], movePowers: [power, null, null, null],
      moveInputs: [{ ...emptyMoveInput(), ...input }] },
    defender: { ...base, ...d }, field,
  })[0]
}

describe('固定・HP依存・反射・一撃必殺', () => {
  it.each([
    ['ちきゅうなげ', 50], ['ナイトヘッド', 50], ['いかりのまえば', 45], ['がむしゃら', 51], ['いのちがけ', 40],
    ['カウンター', 42], ['ミラーコート', 42], ['ほうふく', 31], ['メタルバースト', 31],
    ['つのドリル', 91], ['ハサミギロチン', 91], ['じわれ', 91], ['ぜったいれいど', 91],
  ] as const)('%s は急所・壁・持ち物・特性・きょけん後の補正を受けない', (name, expected) => {
    const r = row(name, { targetHp: 91, userHp: 40, receivedDamage: 21 }, { itemName: 'いのちのたま' },
      { abilityName: 'マルチスケイル', abilityActivated: true, glaiveRushVulnerable: true }, null,
      { ...createDefaultBattleField(), isReflect: true, isLightScreen: true })
    expect(r.result.rolls).toEqual(Array(16).fill(expected))
    expect(r.critResult).toEqual(r.result)
  })
  it.each(['ちきゅうなげ', 'いかりのまえば', 'がむしゃら', 'いのちがけ', 'カウンター', 'つのドリル', 'ハサミギロチン'])('%s のゴースト無効ときもったま', name => {
    const d: Partial<PokemonBattleState> = { types: ['ゴースト'] }
    expect(row(name, {}, {}, d).outcome?.kind).toBe('noEffect')
    expect(row(name, { receivedDamage: 1, userHp: 1 }, { abilityName: 'きもったま' }, d).result.max).toBeGreaterThan(0)
  })
  it('無効判定は入力・失敗より優先する', () => {
    expect(row('ナイトヘッド', {}, {}, { types: ['ノーマル'] }).outcome?.kind).toBe('noEffect')
    expect(row('ミラーコート', {}, {}, { types: ['あく'] }).outcome?.kind).toBe('noEffect')
    for (const name of ['ほうふく', 'メタルバースト']) {
      expect(row(name, { receivedDamage: 1 }, {}, { types: ['ゴースト'] }).result.max).toBe(1)
    }
    expect(row('いかりのまえば', { targetHp: 1 }).result.max).toBe(1)
    expect(row('がむしゃら').outcome?.kind).toBe('failed')
    expect(row('がむしゃら', { userHp: 174 }).result.max).toBe(1)
  })
  it('じわれの接地、がんじょう、かたやぶり、ぜったいれいどのこおり判定', () => {
    for (const abilityName of ['がんじょう', 'ふゆう', 'どしょく']) {
      expect(row('じわれ', {}, {}, { abilityName }).result.max).toBe(0)
      expect(row('じわれ', {}, { abilityName: 'かたやぶり' }, { abilityName }).result.max).toBe(175)
    }
    expect(row('じわれ', {}, {}, { types: ['ひこう'] }).result.max).toBe(0)
    expect(row('じわれ', {}, { itemName: 'こうかくレンズ' }, { types: ['ひこう'] }, null,
      { ...createDefaultBattleField(), isGravity: true }).outcome).toMatchObject({ hitChance: 0.3 })
    expect(row('ぜったいれいど', {}, {}, { types: ['こおり'] }).result.max).toBe(0)
    expect(row('ぜったいれいど').outcome).toMatchObject({ hitChance: 0.2 })
    expect(row('ぜったいれいど', {}, { types: ['こおり'] }).outcome).toMatchObject({ hitChance: 0.3 })
  })
  it('なげつけるの失敗とふくろだたきの各発', () => {
    for (const itemName of [null, 'メガストーン', 'ノーマルジュエル']) {
      expect(row('なげつける', {}, { itemName }).outcome?.kind).toBe('failed')
    }
    expect(row('なげつける', {}, { itemName: 'パンチグローブ' }).result.basePower).toBe(30)
    const r = row('ふくろだたき', { allyBaseAtks: [0, 129, 50] })
    expect(r.perHitResults?.map(h => h.basePower)).toEqual([15, 17, 10])
    expect(r.result.max).toBe(r.perHitResults?.reduce((n, h) => n + h.max, 0))
  })
  it.each([
    ['ちきゅうなげ', 0], ['ナイトヘッド', 0], ['いのちがけ', 0], ['なげつける', 130],
    ['はきだす', 100], ['はきだす', 200], ['はきだす', 300], ['プレゼント', 40], ['プレゼント', 80], ['プレゼント', 120],
  ] as const)('@smogon/calc Lv50 ミュウ同士 %s %i', (name, power) => {
    const gen = Generations.get(9)
    const move = MoveRepository.findByName(name)!
    const dmg = calculate(gen, new Pokemon(gen, 'Mew', { level: 50, item: 'Iron Ball' }),
      new Pokemon(gen, 'Mew', { level: 50 }),
      new Move(gen, move.nameEn, move.powerOptions ? { overrides: { basePower: power } } : {})).damage
    const result = row(name, {}, { itemName: 'くろいてっきゅう' }, {}, power).result
    expect(result.rolls).toEqual(typeof dmg === 'number' ? Array(16).fill(dmg) : dmg)
  })
})

describe('時点HPと反射元の分布', () => {
  it('最後の一発を回復後も乱数別に反射し、身代わりへの攻撃は反射しない', () => {
    const events: SeqEvent[] = [
      { kind: 'incoming', dmg: [10], hits: [[10], [15, 25]], trackDamage: true },
      { kind: 'attackerRecover', amount: 50 },
      { kind: 'attack', dmg: [], damageRule: reflectRule('メタルバースト') },
    ]
    expect(runBattleSequence(events, 100, 100).steps[2].defenderHpDist).toEqual(new Map([[78, 0.5], [63, 0.5]]))
    expect(runBattleSequence([{ kind: 'substitute', side: 'attacker' }, ...events], 100, 100).steps[3].ruleDamage?.failedProb).toBe(1)
  })
  it('いのちがけで両者瀕死、身代わりなら使用者のみ瀕死', () => {
    const hit: SeqEvent = { kind: 'attack', dmg: [], damageRule: { type: 'user-hp' } }
    expect(runBattleSequence([hit], 150, 100).bothFaintProb).toBe(1)
    const result = runBattleSequence([{ kind: 'substitute', side: 'defender' }, hit], 150, 100)
    expect(result.attackerFaintProb).toBe(1)
    expect(result.defenderKoProb).toBe(0)
  })
  it('前歯とがむしゃらは時点HPを使う', () => {
    const r = runBattleSequence([
      { kind: 'attack', dmg: [], damageRule: { type: 'half-target-hp' } },
      { kind: 'attack', dmg: [], damageRule: { type: 'hp-gap' } },
    ], 45, 180, { defenderStartHp: 131 })
    expect(r.steps[1].ruleDamage).toEqual({ min: 21, max: 21, failedProb: 0 })
  })
})
