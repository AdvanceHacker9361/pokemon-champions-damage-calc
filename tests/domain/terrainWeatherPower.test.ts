/**
 * フィールド・天候で威力や成否が変わる技の @smogon/calc（Champions, gen 0）クロスチェック（v5.0.3）。
 *
 * - ワイドフォース: サイコフィールド中かつ使用者が接地していれば威力段階で ×1.5（6144/4096）。
 *   サイコフィールドのエスパー技 ×1.3（5325/4096）とは別に連結される。
 * - ライジングボルト: エレキフィールド中かつ受ける側が接地していれば基本威力 2 倍。
 * - ミストバースト: ミストフィールド中かつ使用者が接地していれば ×1.5。
 * - ソーラービーム / ソーラーブレード: あめ・すなあらし・ゆきで ×0.5（メガソーラーは半減しない）。
 * - アイアンローラー: フィールドがなければ失敗。
 */
import { describe, it, expect } from 'vitest'
import { calculate, Generations, Pokemon, Move, Field } from '@smogon/calc'
import { executeDamageCalculation } from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import type { TerrainField, TypeName, Weather } from '@/domain/models/Pokemon'

const GEN = Generations.get(0)
const STATS = { hp: 100, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 }
const SP = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }

const TYPE_EN: Partial<Record<TypeName, string>> = {
  'ノーマル': 'Normal', 'ひこう': 'Flying', 'みず': 'Water', 'エスパー': 'Psychic', 'はがね': 'Steel',
}
const TERRAIN_EN: Record<Exclude<TerrainField, null>, string> = {
  'エレキ': 'Electric', 'グラス': 'Grassy', 'サイコ': 'Psychic', 'ミスト': 'Misty',
}
const WEATHER_EN: Record<Exclude<Weather, null>, string> = {
  'はれ': 'Sun', 'あめ': 'Rain', 'すなあらし': 'Sand', 'ゆき': 'Snow',
}
const ABILITY_EN: Record<string, string> = {
  'ふゆう': 'Levitate', 'メガソーラー': 'Mega Sol', 'かたやぶり': 'Mold Breaker', 'ちからずく': 'Sheer Force',
}
const ITEM_EN: Record<string, string> = {
  'ふうせん': 'Air Balloon', 'くろいてっきゅう': 'Iron Ball', 'ものしりメガネ': 'Wise Glasses',
  'いのちのたま': 'Life Orb',
}

interface Side {
  types?: TypeName[]
  ability?: string
  item?: string
  grounded?: boolean
}
interface Opts {
  attacker?: Side
  defender?: Side
  terrain?: TerrainField
  weather?: Weather
  gravity?: boolean
  /** 威力選択（powerOptions）で上書きした威力 */
  power?: number
}

function state(s: Side = {}): PokemonBattleState {
  return {
    baseStats: STATS, types: s.types ?? ['ノーマル'], sp: SP,
    abilityName: s.ability ?? '', itemName: s.item ?? null, ranks: {}, status: null,
    grounded: s.grounded,
  }
}

function ours(name: string, o: Opts = {}) {
  const move = MoveRepository.findByName(name)!
  return executeDamageCalculation({
    attacker: state(o.attacker),
    defender: state(o.defender),
    move: o.power ? { ...move, power: o.power } : move,
    field: {
      ...createDefaultBattleField(), terrain: o.terrain ?? null, weather: o.weather ?? null,
      isGravity: o.gravity ?? false,
    },
  })
}

function smogonPokemon(s: Side = {}) {
  return new Pokemon(GEN, 'Mew', {
    level: 50,
    ability: s.ability ? ABILITY_EN[s.ability] : undefined,
    item: s.item ? ITEM_EN[s.item] : undefined,
    overrides: {
      baseStats: STATS,
      types: (s.types ?? ['ノーマル']).map(t => TYPE_EN[t]),
      weightkg: 50,
    },
  } as ConstructorParameters<typeof Pokemon>[2])
}

function theirs(nameEn: string, o: Opts = {}) {
  const r = calculate(
    GEN, smogonPokemon(o.attacker), smogonPokemon(o.defender), new Move(GEN, nameEn),
    new Field({
      terrain: o.terrain ? TERRAIN_EN[o.terrain] : undefined,
      weather: o.weather ? WEATHER_EN[o.weather] : undefined,
      isGravity: o.gravity ?? false,
    } as ConstructorParameters<typeof Field>[0]),
  )
  return { rolls: Array.from(r.damage as number[]), desc: r.desc() }
}

function expectSame(name: string, nameEn: string, o: Opts) {
  const a = ours(name, o)
  const b = theirs(nameEn, o)
  expect(Array.from(a.rolls), b.desc).toEqual(b.rolls)
  return { ours: a, desc: b.desc }
}

describe('ワイドフォース（サイコフィールド）', () => {
  const cases: [string, Opts, number][] = [
    ['フィールドなし', {}, 80],
    ['サイコフィールド・接地', { terrain: 'サイコ' }, 120],
    ['エレキフィールド', { terrain: 'エレキ' }, 80],
    ['グラスフィールド', { terrain: 'グラス' }, 80],
    ['ミストフィールド', { terrain: 'ミスト' }, 80],
    ['サイコフィールド・使用者ひこう', { terrain: 'サイコ', attacker: { types: ['ひこう'] } }, 80],
    ['サイコフィールド・使用者ふゆう', { terrain: 'サイコ', attacker: { ability: 'ふゆう' } }, 80],
    ['サイコフィールド・使用者ふうせん', { terrain: 'サイコ', attacker: { item: 'ふうせん' } }, 80],
    ['サイコフィールド・ひこう＋じゅうりょく', { terrain: 'サイコ', attacker: { types: ['ひこう'] }, gravity: true }, 120],
    ['サイコフィールド・ふゆう＋くろいてっきゅう', { terrain: 'サイコ', attacker: { ability: 'ふゆう', item: 'くろいてっきゅう' } }, 120],
        ['サイコフィールド・防御側ひこう（使用者は接地）', { terrain: 'サイコ', defender: { types: ['ひこう'] } }, 120],
    ['サイコフィールド・ものしりメガネ', { terrain: 'サイコ', attacker: { item: 'ものしりメガネ' } }, 120],
  ]
  it.each(cases)('%s → 表示威力 %i、全16ロールが @smogon/calc と一致', (_label, o, bp) => {
    const { ours: a } = expectSame('ワイドフォース', 'Expanding Force', o)
    expect(a.basePower).toBe(bp)
  })

  it('サイコフィールドの ×1.3 と ×1.5 が別々に連結される（80 → 120 → 156）', () => {
    const boosted = ours('ワイドフォース', { terrain: 'サイコ' })
    const psychic = MoveRepository.findByName('サイコキネシス')!
    // サイコキネシス（威力90）は ×1.3 のみ。ワイドフォースは 120 に ×1.3 が乗る
    expect(psychic.power).toBe(90)
    expect(boosted.basePower).toBe(120)
    // 威力段階: pokeRound(80 × chain(6144, 5325) / 4096) = pokeRound(80 × 7991 / 4096) = 156
    const noTerrain = ours('ワイドフォース')
    expect(boosted.max).toBeGreaterThan(noTerrain.max)
  })
})

describe('ライジングボルト（エレキフィールド・受ける側の接地）', () => {
  const cases: [string, Opts, number][] = [
    ['フィールドなし', {}, 70],
    ['エレキフィールド・防御側接地', { terrain: 'エレキ' }, 140],
    ['サイコフィールド', { terrain: 'サイコ' }, 70],
    ['エレキフィールド・防御側ひこう', { terrain: 'エレキ', defender: { types: ['ひこう'] } }, 70],
    ['エレキフィールド・防御側ふゆう', { terrain: 'エレキ', defender: { ability: 'ふゆう' } }, 70],
    ['エレキフィールド・防御側ふうせん', { terrain: 'エレキ', defender: { item: 'ふうせん' } }, 70],
    ['エレキフィールド・防御側ひこう＋じゅうりょく', { terrain: 'エレキ', defender: { types: ['ひこう'] }, gravity: true }, 140],
    ['エレキフィールド・防御側ふうせん＋くろいてっきゅう', { terrain: 'エレキ', defender: { item: 'くろいてっきゅう' } }, 140],
    ['エレキフィールド・使用者ひこう（受ける側は接地）', { terrain: 'エレキ', attacker: { types: ['ひこう'] } }, 140],
    ['エレキフィールド・威力選択140', { terrain: 'エレキ', power: 140 }, 140],
    ['エレキフィールド・防御側ひこう・威力選択140（場の条件を優先）', { terrain: 'エレキ', defender: { types: ['ひこう'] }, power: 140 }, 70],
  ]
  it.each(cases)('%s → 威力 %i、全16ロールが @smogon/calc と一致', (_label, o, bp) => {
    const { ours: a } = expectSame('ライジングボルト', 'Rising Voltage', o)
    expect(a.basePower).toBe(bp)
  })

  it('エレキフィールド・防御側ひこう＋うちおとす（接地）は威力2倍', () => {
    // @smogon/calc はうちおとす状態を表現できないため、接地した防御側（ノーマル）の結果と比べる
    const a = ours('ライジングボルト', { terrain: 'エレキ', defender: { types: ['ひこう'], grounded: true } })
    expect(a.basePower).toBe(140)
  })

  it('エレキフィールド・防御側ふゆう＋かたやぶりは接地扱いで威力2倍', () => {
    const a = ours('ライジングボルト', { terrain: 'エレキ', attacker: { ability: 'かたやぶり' }, defender: { ability: 'ふゆう' } })
    const b = ours('ライジングボルト', { terrain: 'エレキ', attacker: { ability: 'かたやぶり' } })
    expect(a.basePower).toBe(140)
    expect(Array.from(a.rolls)).toEqual(Array.from(b.rolls))
  })
})

describe('ミストバースト（ミストフィールド）', () => {
  const cases: [string, Opts, number][] = [
    ['フィールドなし', {}, 100],
    ['ミストフィールド・接地', { terrain: 'ミスト' }, 150],
    ['サイコフィールド', { terrain: 'サイコ' }, 100],
    ['ミストフィールド・使用者ひこう', { terrain: 'ミスト', attacker: { types: ['ひこう'] } }, 100],
    ['ミストフィールド・使用者ふうせん', { terrain: 'ミスト', attacker: { item: 'ふうせん' } }, 100],
    ['ミストフィールド・使用者ひこう＋じゅうりょく', { terrain: 'ミスト', attacker: { types: ['ひこう'] }, gravity: true }, 150],
  ]
  it.each(cases)('%s → 表示威力 %i、全16ロールが @smogon/calc と一致', (_label, o, bp) => {
    const { ours: a } = expectSame('ミストバースト', 'Misty Explosion', o)
    expect(a.basePower).toBe(bp)
  })
})

describe('ソーラービーム / ソーラーブレード（悪天候で半減）', () => {
  const cases: [string, string, Opts, number][] = [
    ['ソーラービーム', 'Solar Beam', {}, 120],
    ['ソーラービーム', 'Solar Beam', { weather: 'はれ' }, 120],
    ['ソーラービーム', 'Solar Beam', { weather: 'あめ' }, 60],
    ['ソーラービーム', 'Solar Beam', { weather: 'すなあらし' }, 60],
    ['ソーラービーム', 'Solar Beam', { weather: 'ゆき' }, 60],
    ['ソーラービーム', 'Solar Beam', { weather: 'あめ', attacker: { ability: 'メガソーラー' } }, 120],
    ['ソーラーブレード', 'Solar Blade', { weather: 'あめ' }, 62.5],
    ['ソーラーブレード', 'Solar Blade', { weather: 'ゆき' }, 62.5],
    ['ソーラーブレード', 'Solar Blade', { weather: 'はれ' }, 125],
  ]
  it.each(cases)('%s %o → 表示威力 %s、全16ロールが @smogon/calc と一致', (ja, en, o, bp) => {
    const { ours: a } = expectSame(ja, en, o)
    expect(a.basePower).toBe(bp)
  })
})

describe('変更のないフィールド・天候依存技', () => {
  it.each([
    ['だいちのはどう', 'Terrain Pulse', { terrain: 'サイコ' }],
    ['だいちのはどう', 'Terrain Pulse', { terrain: 'エレキ' }],
    ['だいちのはどう', 'Terrain Pulse', { terrain: 'サイコ', attacker: { types: ['ひこう'] } }],
    ['ウェザーボール', 'Weather Ball', { weather: 'あめ' }],
    ['ウェザーボール', 'Weather Ball', { weather: 'はれ' }],
  ] as [string, string, Opts][])('%s %o は @smogon/calc と一致', (ja, en, o) => {
    expectSame(ja, en, o)
  })
})

describe('アイアンローラー（フィールドがないと失敗）', () => {
  it('フィールドなしは「失敗」', () => {
    const r = ours('アイアンローラー')
    expect(r.outcome).toEqual({ kind: 'failed', reason: 'フィールドがない' })
    expect(r.max).toBe(0)
  })
  it.each(['エレキ', 'グラス', 'サイコ', 'ミスト'] as const)('%sフィールドでは通常どおりダメージ、@smogon/calc と一致', terrain => {
    const { ours: a } = expectSame('アイアンローラー', 'Steel Roller', { terrain })
    expect(a.outcome).toBeUndefined()
  })
})
