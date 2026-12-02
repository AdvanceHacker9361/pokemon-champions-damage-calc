import { describe, it, expect } from 'vitest'
import {
  calculateDamage,
  isProtectPiercingActive,
  resolveMoveTypeEffectiveness,
} from '@/domain/calculators/DamageCalculator'
import type { DamageCalcInput } from '@/domain/calculators/DamageCalculator'
import {
  SKIN_ABILITY_TYPES,
  resolveEffectiveWeather,
  resolveSkinType,
  resolveWeatherAwareMovePower,
  resolveWeatherAwareMoveType,
} from '@/domain/calculators/MoveResolution'
import { resolveBasePower } from '@/domain/calculators/MovePowerResolution'
import type { ComputedStats, TypeName } from '@/domain/models/Pokemon'
import type { MoveData } from '@/domain/models/Move'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { findPassivePreset, resolvePassiveAmount } from '@/domain/models/PassiveEffect'

type Flags = MoveData['flags']

const NO_FLAGS: Flags = {
  contact: false, sound: false, bullet: false, pulse: false,
  punch: false, bite: false, slice: false,
}

function makeMove(
  name: string, type: TypeName, category: '物理' | '特殊', power: number,
  extra: Partial<MoveData> = {},
): MoveData {
  return {
    name, nameEn: name, type, category, power,
    accuracy: 100, pp: 16, priority: 0, flags: { ...NO_FLAGS }, special: null,
    ...extra,
  }
}

const stats = (hp: number, atk: number, def: number, spa: number, spd: number, spe: number): ComputedStats =>
  ({ hp, atk, def, spa, spd, spe })

const baseInput: Omit<DamageCalcInput, 'move'> = {
  attackerStats: stats(175, 180, 120, 180, 120, 130),
  attackerTypes: ['むし'],
  attackerAbility: 'ちどりあし',
  attackerItem: null,
  attackerStatus: null,
  attackerRankModifiers: {},
  attackerWeight: 50,
  defenderStats: stats(190, 120, 130, 120, 130, 100),
  defenderTypes: ['ノーマル'],
  defenderAbility: 'マイペース',
  defenderItem: null,
  defenderStatus: null,
  defenderWeight: 50,
  field: createDefaultBattleField(),
}

function rolls(overrides: Partial<DamageCalcInput> & { move: MoveData }): number[] {
  return Array.from(calculateDamage({ ...baseInput, ...overrides }).rolls)
}

const withField = (patch: Partial<DamageCalcInput['field']>) => ({ ...createDefaultBattleField(), ...patch })

describe('どくぼうそう / ねつぼうそう（威力段階の補正）', () => {
  const phys70 = makeMove('物理70', 'ノーマル', '物理', 70)
  const spec75 = makeMove('特殊75', 'ノーマル', '特殊', 75)

  it('どくぼうそう: どく / もうどく の物理技は威力 ×2（Champions 仕様）', () => {
    const ref = rolls({ move: makeMove('物理140', 'ノーマル', '物理', 140), attackerStatus: 'どく' })
    expect(rolls({ move: phys70, attackerAbility: 'どくぼうそう', attackerStatus: 'どく' })).toEqual(ref)
    expect(rolls({ move: phys70, attackerAbility: 'どくぼうそう', attackerStatus: 'もうどく' })).toEqual(ref)
  })

  it('どくぼうそう: 状態異常なし・特殊技・やけどでは発動しない', () => {
    expect(rolls({ move: phys70, attackerAbility: 'どくぼうそう' })).toEqual(rolls({ move: phys70 }))
    const spec70 = makeMove('特殊70', 'ノーマル', '特殊', 70)
    expect(rolls({ move: spec70, attackerAbility: 'どくぼうそう', attackerStatus: 'どく' }))
      .toEqual(rolls({ move: spec70, attackerStatus: 'どく' }))
    expect(rolls({ move: phys70, attackerAbility: 'どくぼうそう', attackerStatus: 'やけど' }))
      .toEqual(rolls({ move: phys70, attackerStatus: 'やけど' }))
  })

  it('ねつぼうそう: やけど の特殊技は威力 ×1.5（75 → 112、五捨五超入）', () => {
    const ref = rolls({ move: makeMove('特殊112', 'ノーマル', '特殊', 112), attackerStatus: 'やけど' })
    expect(rolls({ move: spec75, attackerAbility: 'ねつぼうそう', attackerStatus: 'やけど' })).toEqual(ref)
    expect(calculateDamage({ ...baseInput, move: spec75, attackerAbility: 'ねつぼうそう', attackerStatus: 'やけど' }).rolls)
      .not.toEqual(calculateDamage({ ...baseInput, move: spec75, attackerStatus: 'やけど' }).rolls)
  })

  it('ねつぼうそう: 物理技・やけど以外では発動しない', () => {
    expect(rolls({ move: phys70, attackerAbility: 'ねつぼうそう', attackerStatus: 'やけど' }))
      .toEqual(rolls({ move: phys70, attackerStatus: 'やけど' }))
    expect(rolls({ move: spec75, attackerAbility: 'ねつぼうそう', attackerStatus: 'どく' }))
      .toEqual(rolls({ move: spec75, attackerStatus: 'どく' }))
  })
})

describe('ドラゴンスキン と スキン特性の共通表', () => {
  const normal = makeMove('のしかかり', 'ノーマル', '物理', 85)

  it('共通表に5種のスキンが登録されている', () => {
    expect(SKIN_ABILITY_TYPES).toEqual({
      'フェアリースキン': 'フェアリー',
      'スカイスキン': 'ひこう',
      'エレキスキン': 'でんき',
      'フリーズスキン': 'こおり',
      'ドラゴンスキン': 'ドラゴン',
    })
    expect(resolveSkinType('ドラゴンスキン')).toBe('ドラゴン')
    expect(resolveSkinType('ちどりあし')).toBeNull()
    expect(resolveSkinType(null)).toBeNull()
  })

  it('ノーマル技をドラゴンタイプに変換する（フェアリーには無効）', () => {
    expect(resolveWeatherAwareMoveType({ moveType: 'ノーマル', weather: null, attackerAbility: 'ドラゴンスキン' }))
      .toBe('ドラゴン')
    expect(rolls({ move: normal, attackerAbility: 'ドラゴンスキン', defenderTypes: ['フェアリー'] }))
      .toEqual(new Array(16).fill(0))
  })

  it('×1.2 は他のスキンと同一（等倍相手・タイプ不一致で比較）', () => {
    expect(rolls({ move: normal, attackerAbility: 'ドラゴンスキン' }))
      .toEqual(rolls({ move: normal, attackerAbility: 'フェアリースキン' }))
    expect(rolls({ move: normal, attackerAbility: 'ドラゴンスキン' }))
      .not.toEqual(rolls({ move: makeMove('ドラゴン技', 'ドラゴン', '物理', 85) }))
  })

  it('ドラゴンタイプの使用者はタイプ一致になる', () => {
    expect(rolls({ move: normal, attackerAbility: 'ドラゴンスキン', attackerTypes: ['ドラゴン'] }))
      .toEqual(rolls({ move: normal, attackerAbility: 'エレキスキン', attackerTypes: ['でんき'] }))
  })

  it('ウェザーボールは変換されず ×1.2 も乗らない', () => {
    const wb = makeMove('ウェザーボール', 'ノーマル', '特殊', 50, { special: 'weather-ball' })
    expect(resolveWeatherAwareMoveType({
      moveType: 'ノーマル', moveSpecial: 'weather-ball', weather: null, attackerAbility: 'ドラゴンスキン',
    })).toBe('ノーマル')
    expect(rolls({ move: wb, attackerAbility: 'ドラゴンスキン' })).toEqual(rolls({ move: wb }))
  })

  it('だいちのはどうはフィールド中はフィールドのタイプが優先される', () => {
    expect(resolveWeatherAwareMoveType({
      moveType: 'ノーマル', moveSpecial: 'terrain-pulse', weather: null, terrain: 'エレキ',
      attackerAbility: 'ドラゴンスキン',
    })).toBe('でんき')
  })
})

describe('メガソーラー: 持ち主の技にだけ晴れを適用する', () => {
  const fire = makeMove('かえんほうしゃ', 'ほのお', '特殊', 90)
  const water = makeMove('なみのり', 'みず', '特殊', 90)
  const rock = makeMove('ストーンエッジ', 'いわ', '物理', 100)

  it('resolveEffectiveWeather は使用者の特性だけを見る', () => {
    expect(resolveEffectiveWeather({ weather: null, attackerAbility: 'メガソーラー' })).toBe('はれ')
    expect(resolveEffectiveWeather({ weather: 'あめ', attackerAbility: 'メガソーラー' })).toBe('はれ')
    expect(resolveEffectiveWeather({ weather: 'あめ', attackerAbility: 'ちどりあし' })).toBe('あめ')
  })

  it('攻撃側: 天候なし・あめでも ほのお ×1.5 / みず ×0.5（晴れと同一）', () => {
    const sun = withField({ weather: 'はれ' })
    expect(rolls({ move: fire, attackerAbility: 'メガソーラー' })).toEqual(rolls({ move: fire, field: sun }))
    expect(rolls({ move: fire, attackerAbility: 'メガソーラー', field: withField({ weather: 'あめ' }) }))
      .toEqual(rolls({ move: fire, field: sun }))
    expect(rolls({ move: water, attackerAbility: 'メガソーラー' })).toEqual(rolls({ move: water, field: sun }))
  })

  it('防御側のメガソーラーは攻撃側の技に影響しない', () => {
    expect(rolls({ move: fire, defenderAbility: 'メガソーラー' })).toEqual(rolls({ move: fire }))
    const rain = withField({ weather: 'あめ' })
    expect(rolls({ move: water, defenderAbility: 'メガソーラー', field: rain })).toEqual(rolls({ move: water, field: rain }))
  })

  it('防御側メガソーラーではウェザーボールの威力・タイプは変わらない', () => {
    expect(resolveBasePower({
      move: { power: 50, special: 'weather-ball' },
      attackerStats: baseInput.attackerStats,
      defenderStats: baseInput.defenderStats,
      weather: null,
    })).toBe(50)
    expect(resolveWeatherAwareMovePower({ movePower: 50, moveSpecial: 'weather-ball', weather: null, attackerAbility: 'メガソーラー' }))
      .toBe(100)
  })

  it('相手の天候依存特性は実際の場の天候を使う（こだいかっせい）', () => {
    // 防御側こだいかっせい（B が最大）: 攻撃側メガソーラーでは発動しない
    const paradoxDef = { defenderStats: stats(190, 100, 150, 100, 120, 80), defenderAbility: 'こだいかっせい' }
    expect(rolls({ move: rock, ...paradoxDef, attackerAbility: 'メガソーラー' }))
      .toEqual(rolls({ move: rock, ...paradoxDef, defenderAbility: 'マイペース' }))
    // 本物の晴れなら発動する（対照）
    expect(rolls({ move: rock, ...paradoxDef, field: withField({ weather: 'はれ' }) }))
      .not.toEqual(rolls({ move: rock, ...paradoxDef, defenderAbility: 'マイペース', field: withField({ weather: 'はれ' }) }))
  })

  it('攻撃側の天候依存特性も相手のメガソーラーでは発動しない（サンパワー / こだいかっせい）', () => {
    expect(rolls({ move: fire, attackerAbility: 'サンパワー', defenderAbility: 'メガソーラー' }))
      .toEqual(rolls({ move: fire }))
    expect(rolls({ move: rock, attackerAbility: 'こだいかっせい', defenderAbility: 'メガソーラー' }))
      .toEqual(rolls({ move: rock }))
  })

  it('攻撃側メガソーラーでも防御側の砂嵐特防補正・攻撃側以外の天候は場の天候のまま', () => {
    const special = makeMove('サイコキネシス', 'エスパー', '特殊', 90)
    const sand = withField({ weather: 'すなあらし' })
    expect(rolls({ move: special, attackerAbility: 'メガソーラー', defenderTypes: ['いわ'], field: sand }))
      .toEqual(rolls({ move: special, defenderTypes: ['いわ'], field: sand }))
  })

  it('すなのちから: 防御側メガソーラーがあっても砂嵐なら発動する', () => {
    const sand = withField({ weather: 'すなあらし' })
    expect(rolls({ move: rock, attackerAbility: 'すなのちから', defenderAbility: 'メガソーラー', field: sand }))
      .toEqual(rolls({ move: rock, attackerAbility: 'すなのちから', field: sand }))
    expect(rolls({ move: rock, attackerAbility: 'すなのちから', field: sand }))
      .not.toEqual(rolls({ move: rock, field: sand }))
  })
})

describe('かんつうドリル / ふかしのこぶし: まもる貫通（接触技 ×0.25）', () => {
  const contact = makeMove('とっしん', 'ノーマル', '物理', 90, { flags: { ...NO_FLAGS, contact: true } })
  const nonContact = makeMove('いわなだれ', 'いわ', '物理', 90)
  const quarter = (d: number) => Math.max(1, Math.floor((d * 1024 + 2047) / 4096))

  it.each(['かんつうドリル', 'ふかしのこぶし'])('%s: トグルON の接触技は最終ダメージ ×0.25', (ability) => {
    const ref = rolls({ move: contact, attackerAbility: ability })
    const pierced = rolls({ move: contact, attackerAbility: ability, attackerAbilityActivated: true })
    expect(pierced).toEqual(ref.map(quarter))
  })

  it('トグルOFF（既定）・非接触技・他の特性では変化しない', () => {
    expect(rolls({ move: nonContact, attackerAbility: 'かんつうドリル', attackerAbilityActivated: true }))
      .toEqual(rolls({ move: nonContact, attackerAbility: 'かんつうドリル' }))
    expect(rolls({ move: contact, attackerAbility: 'かたやぶり', attackerAbilityActivated: true }))
      .toEqual(rolls({ move: contact, attackerAbility: 'かたやぶり' }))
    expect(isProtectPiercingActive('ふかしのこぶし', undefined, contact)).toBe(false)
    expect(isProtectPiercingActive('ふかしのこぶし', true, contact)).toBe(true)
    expect(isProtectPiercingActive('みえないこぶし', true, contact)).toBe(false)
  })

  it('いのちのたま等の最終補正の後に掛かる', () => {
    const ref = rolls({ move: contact, attackerAbility: 'かんつうドリル', attackerItem: 'いのちのたま' })
    expect(rolls({ move: contact, attackerAbility: 'かんつうドリル', attackerItem: 'いのちのたま', attackerAbilityActivated: true }))
      .toEqual(ref.map(quarter))
  })
})

describe('丸め: タイプ相性・いのちのたま・たつじんのおび（Showdown modifyDamage 準拠）', () => {
  const fighting = makeMove('かわらわり', 'かくとう', '物理', 75)

  it('0.25倍は 1 段ごとに切り捨て: floor(floor(d/2)/2)', () => {
    // 等倍（ノーマル単は かくとう 2倍なので、等倍は むし 以外の…ここでは ほのお 相手を使う）
    const neutral = rolls({ move: fighting, defenderTypes: ['ほのお'] })
    const quarter = rolls({ move: fighting, defenderTypes: ['どく', 'むし'] }) // 0.5 × 0.5
    expect(quarter).toEqual(neutral.map(d => Math.max(1, Math.floor(Math.floor(d / 2) / 2))))
    // 旧実装（pokeRound(d × 0.25)）とは d % 4 === 3 のロールで食い違う
    expect(neutral.some(d => d % 4 === 3)).toBe(true)
  })

  it('0.5倍は切り捨て、4倍は正確に ×4', () => {
    const neutral = rolls({ move: fighting, defenderTypes: ['ほのお'] })
    expect(rolls({ move: fighting, defenderTypes: ['どく'] })).toEqual(neutral.map(d => Math.floor(d / 2)))
    expect(rolls({ move: fighting, defenderTypes: ['ノーマル', 'あく'] })).toEqual(neutral.map(d => d * 4))
  })

  it('いのちのたま: 5324/4096 を五捨五超入で掛ける', () => {
    const ref = rolls({ move: fighting, defenderTypes: ['ほのお'] })
    expect(rolls({ move: fighting, defenderTypes: ['ほのお'], attackerItem: 'いのちのたま' }))
      .toEqual(ref.map(d => Math.floor((d * 5324 + 2047) / 4096)))
  })

  it('たつじんのおび: 抜群時のみ 4915/4096 を五捨五超入で掛ける', () => {
    const ref = rolls({ move: fighting })
    expect(rolls({ move: fighting, attackerItem: 'たつじんのおび' }))
      .toEqual(ref.map(d => Math.floor((d * 4915 + 2047) / 4096)))
    expect(rolls({ move: fighting, defenderTypes: ['ほのお'], attackerItem: 'たつじんのおび' }))
      .toEqual(rolls({ move: fighting, defenderTypes: ['ほのお'] }))
  })

  it('フリーズドライ: みず/ひこう に 4倍、みず/はがね に 等倍（こおり→はがね 0.5 × みず 2）', () => {
    const fd = makeMove('フリーズドライ', 'こおり', '特殊', 70, { special: 'freeze-dry' })
    const ice = makeMove('比較用', 'こおり', '特殊', 70)
    const neutral = rolls({ move: ice })
    expect(rolls({ move: fd, defenderTypes: ['みず', 'ひこう'] })).toEqual(neutral.map(d => d * 4))
    expect(rolls({ move: fd, defenderTypes: ['みず', 'はがね'] })).toEqual(neutral)
  })
})

describe('フライングプレス: 相性は かくとう × ひこう', () => {
  const fp = makeMove('フライングプレス', 'かくとう', '物理', 100, {
    special: 'flying-press', flags: { ...NO_FLAGS, contact: true },
  })
  const plainFighting = makeMove('比較用', 'かくとう', '物理', 100, { flags: { ...NO_FLAGS, contact: true } })

  it('resolveMoveTypeEffectiveness', () => {
    expect(resolveMoveTypeEffectiveness('かくとう', 'flying-press', ['くさ'])).toBe(2)
    expect(resolveMoveTypeEffectiveness('かくとう', 'flying-press', ['くさ', 'あく'])).toBe(4)
    expect(resolveMoveTypeEffectiveness('かくとう', 'flying-press', ['いわ'])).toBe(1)
    expect(resolveMoveTypeEffectiveness('かくとう', 'flying-press', ['はがね', 'でんき'])).toBe(0.5)
    expect(resolveMoveTypeEffectiveness('かくとう', 'flying-press', ['ゴースト'])).toBe(0)
    expect(resolveMoveTypeEffectiveness('かくとう', null, ['くさ'])).toBe(1)
  })

  it('くさ/あく に 4倍（かくとう 4倍相手と同一のロール）', () => {
    expect(rolls({ move: fp, defenderTypes: ['くさ', 'あく'] }))
      .toEqual(rolls({ move: plainFighting, defenderTypes: ['ノーマル', 'あく'] }))
  })

  it('いわ は かくとう2倍 × ひこう0.5倍 = 等倍', () => {
    expect(rolls({ move: fp, defenderTypes: ['いわ'] }))
      .toEqual(rolls({ move: plainFighting, defenderTypes: ['ほのお'] }))
  })

  it('タイプ一致は かくとう で判定（ひこうタイプの使用者は不一致）', () => {
    expect(rolls({ move: fp, attackerTypes: ['かくとう'], defenderTypes: ['いわ'] }))
      .toEqual(rolls({ move: plainFighting, attackerTypes: ['かくとう'], defenderTypes: ['ほのお'] }))
    expect(rolls({ move: fp, attackerTypes: ['ひこう'], defenderTypes: ['いわ'] }))
      .toEqual(rolls({ move: plainFighting, defenderTypes: ['ほのお'] }))
  })

  it('ゴーストには無効、きもったまなら ひこう部分のみの相性で当たる', () => {
    expect(rolls({ move: fp, defenderTypes: ['ゴースト'] })).toEqual(new Array(16).fill(0))
    expect(rolls({ move: fp, attackerAbility: 'きもったま', defenderTypes: ['ゴースト'] }))
      .toEqual(rolls({ move: plainFighting, defenderTypes: ['ほのお'] }))
  })

  it('半減実（ヨプのみ）は かくとう×ひこう の結果が抜群のときに発動する', () => {
    // くさ: かくとう 等倍 × ひこう 2倍 = 2倍 → ヨプのみ発動
    const withBerry = rolls({ move: fp, defenderTypes: ['くさ'], defenderItem: 'ヨプのみ' })
    const noBerry = rolls({ move: fp, defenderTypes: ['くさ'] })
    expect(withBerry).not.toEqual(noBerry)
  })
})

describe('しおづけ（Champions 仕様: 1/16、みず/はがね は 1/8）', () => {
  it('プリセットの割合とラベル', () => {
    const normal = findPassivePreset('saltCure')!
    const weak = findPassivePreset('saltCureWeak')!
    expect(normal.amount).toEqual({ type: 'ratio', num: 1, den: 16, rounding: 'floor' })
    expect(weak.amount).toEqual({ type: 'ratio', num: 1, den: 8, rounding: 'floor' })
    expect(normal.label).toContain('1/16')
    expect(weak.label).toContain('1/8')
    expect(resolvePassiveAmount(normal.amount, { targetMaxHp: 207, targetTypes: ['ノーマル'] })).toBe(12)
    expect(resolvePassiveAmount(weak.amount, { targetMaxHp: 207, targetTypes: ['みず'] })).toBe(25)
  })
})
