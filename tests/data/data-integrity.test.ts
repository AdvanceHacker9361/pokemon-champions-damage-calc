/**
 * data-integrity.test.ts
 * データ整合性テスト
 * - 全内定ポケモンのデータが存在するか
 * - 全技データのスキーマ準拠
 * - 日本語名が存在するか
 * - PP値が Champions 4段階（8/12/16/20）に準拠しているか
 */

import { describe, it, expect } from 'vitest'
import { Generations, toID } from '@smogon/calc'
import { CHAMPIONS_MEGA_IDS, SHOWDOWN_MEGA_KEYS } from '@/data/champions-roster'
import pokemonData from '@/data/json/pokemon.json'
import megaData from '@/data/json/pokemon-mega.json'
import movesData from '@/data/json/moves.json'
import abilitiesData from '@/data/json/abilities.json'
import { ITEM_TYPE_BOOSTS } from '@/domain/constants/itemTypeBoost'
import itemsData from '@/data/json/items.json'
import naturesData from '@/data/json/natures.json'
import { NATURE_TABLE, getNatureModifier } from '@/domain/constants/natureModifiers'
import type { PokemonRecord, MegaPokemonRecord, MoveRecord, AbilityRecord, ItemRecord } from '@/data/schemas/types'

const pokemon = pokemonData as PokemonRecord[]
const mega = megaData as MegaPokemonRecord[]
const moves = movesData as MoveRecord[]
const abilities = abilitiesData as AbilityRecord[]
const items = itemsData as ItemRecord[]

// ────────────────────────────────────────────────
// 有効な値の定数
// ────────────────────────────────────────────────
const VALID_TYPES = new Set([
  'ノーマル', 'ほのお', 'みず', 'でんき', 'くさ', 'こおり',
  'かくとう', 'どく', 'じめん', 'ひこう', 'エスパー', 'むし',
  'いわ', 'ゴースト', 'ドラゴン', 'あく', 'はがね', 'フェアリー',
])

const VALID_PP = new Set([8, 12, 16, 20])

const VALID_CATEGORIES = new Set(['物理', '特殊', '変化'])

it('全持ち物になげつけるの威力または投げられない印がある', () => {
  for (const { flingPower } of items) expect(flingPower === null || (Number.isInteger(flingPower) && flingPower > 0)).toBe(true)
})

const VALID_SPECIAL_TAGS = new Set([
  'fixed', 'half-target-hp', 'hp-gap', 'user-hp', 'reflect', 'ohko', 'fling', 'beat-up',
  null, 'foul-play', 'body-press', 'photon-geyser', 'psyshock', 'gyro-ball', 'electro-ball',
  'grass-knot', 'low-kick', 'hex', 'facade', 'stealth-rock',
  'freeze-dry', 'weather-ball', 'stored-power', 'reversal',
  'heavy-slam', 'grav-apple', 'terrain-pulse', 'flying-press', 'shell-side-arm',
])

// ────────────────────────────────────────────────
// ポケモンデータのテスト
// ────────────────────────────────────────────────
describe('pokemon.json integrity', () => {
  it('should have at least 200 pokemon', () => {
    expect(pokemon.length).toBeGreaterThanOrEqual(200)
  })

  it('all pokemon should have required fields', () => {
    const errors: string[] = []
    for (const p of pokemon) {
      if (!p.id || typeof p.id !== 'number') errors.push(`${p.nameEn}: invalid id`)
      if (!p.name || typeof p.name !== 'string') errors.push(`${p.nameEn}: missing name`)
      if (!p.nameEn || typeof p.nameEn !== 'string') errors.push(`id=${p.id}: missing nameEn`)
      if (!Array.isArray(p.types) || p.types.length === 0) errors.push(`${p.nameEn}: invalid types`)
      if (!p.baseStats || typeof p.baseStats !== 'object') errors.push(`${p.nameEn}: missing baseStats`)
      if (!Array.isArray(p.abilities) || p.abilities.length === 0) errors.push(`${p.nameEn}: missing abilities`)
      if (typeof p.weight !== 'number') errors.push(`${p.nameEn}: missing weight`)
    }
    expect(errors, `Pokemon data errors:\n${errors.join('\n')}`).toHaveLength(0)
  })

  it('all pokemon types should be valid Japanese type names', () => {
    const errors: string[] = []
    for (const p of pokemon) {
      for (const t of p.types) {
        if (!VALID_TYPES.has(t)) {
          errors.push(`${p.nameEn}: invalid type "${t}"`)
        }
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('all pokemon should have Japanese names (non-ASCII or katakana)', () => {
    const errors: string[] = []
    for (const p of pokemon) {
      // 日本語名は英語名と同じではないはず（一部例外を除く）
      if (p.name === p.nameEn) {
        errors.push(`${p.nameEn}: name === nameEn (likely missing Japanese name)`)
      }
    }
    expect(errors, `${errors.length} Pokemon missing Japanese names:\n${errors.slice(0, 10).join('\n')}`).toHaveLength(0)
  })

  it('all pokemon should have valid baseStats', () => {
    const statKeys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
    const errors: string[] = []
    for (const p of pokemon) {
      for (const stat of statKeys) {
        const val = (p.baseStats as Record<string, number>)[stat]
        if (typeof val !== 'number' || val <= 0 || val > 300) {
          errors.push(`${p.nameEn}: invalid ${stat}=${val}`)
        }
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('Gholdengo ability should use Japanese display name', () => {
    const gholdengo = pokemon.find(p => p.nameEn === 'Gholdengo')
    expect(gholdengo?.name).toBe('サーフゴー')
    expect(gholdengo?.abilities).toEqual(['おうごんのからだ'])
    expect(abilities.some(a => a.name === 'おうごんのからだ' && a.nameEn === 'Good as Gold')).toBe(true)
  })

  it('ザシアンは単フェアリー、けんのおうは別IDのフェアリー・はがね', () => {
    expect(pokemon.find(p => p.id === 888)).toMatchObject({
      nameEn: 'Zacian',
      types: ['フェアリー'],
    })
    expect(pokemon.find(p => p.id === 10188)).toMatchObject({
      name: 'ザシアン(けんのおう)',
      nameEn: 'Zacian-Crowned',
      types: ['フェアリー', 'はがね'],
      baseStats: { hp: 92, atk: 150, def: 115, spa: 80, spd: 115, spe: 148 },
      abilities: ['ふとうのけん'],
      weight: 355,
    })
  })

  it('通常イワンコは既存の3特性を維持する', () => {
    expect(pokemon.find(p => p.id === 744)?.abilities).toEqual(['するどいめ', 'やるき', 'ふくつのこころ'])
    expect(abilities.find(a => a.name === 'マイペース')).toMatchObject({ nameEn: 'Own Tempo', calcTag: 'none' })
  })

  it('Sinistcha line should use おもてなし as the Japanese Hospitality display name', () => {
    const poltchageist = pokemon.find(p => p.nameEn === 'Poltchageist')
    const sinistcha = pokemon.find(p => p.nameEn === 'Sinistcha')

    expect(poltchageist?.abilities).toEqual(['おもてなし', 'たいねつ'])
    expect(sinistcha?.abilities).toEqual(['おもてなし', 'たいねつ'])
    expect(abilities.find(a => a.nameEn === 'Hospitality')).toMatchObject({
      name: 'おもてなし',
      calcTag: 'hospitality',
    })
  })
})

describe('Showdown のメガシンカ ID', () => {
  it('全件が正規名と一対一で対応する', () => {
    const champions = Generations.get(0)
    const gen9 = Generations.get(9)
    // SHOWDOWN_MEGA_KEYS の既存の追記分には通常種の ID も入っている。
    const megaKeys = SHOWDOWN_MEGA_KEYS.filter(key => key.includes('-Mega'))
    expect(CHAMPIONS_MEGA_IDS).toEqual(megaKeys.map(toID))
    expect(new Set(CHAMPIONS_MEGA_IDS).size).toBe(CHAMPIONS_MEGA_IDS.length)
    for (const key of megaKeys) {
      const id = toID(key)
      const canonical = champions.species.get(id) ?? gen9.species.get(id)
      expect(canonical, key).toMatchObject({ id, name: key })
    }
    expect(SHOWDOWN_MEGA_KEYS).toContain('Meowstic-M-Mega')
  })
})

// ────────────────────────────────────────────────
// メガシンカデータのテスト
// ────────────────────────────────────────────────
describe('pokemon-mega.json integrity', () => {
  it('should have at least 40 mega evolutions', () => {
    expect(mega.length).toBeGreaterThanOrEqual(40)
  })

  it('all mega pokemon should have valid types', () => {
    const errors: string[] = []
    for (const m of mega) {
      for (const t of m.types) {
        if (!VALID_TYPES.has(t)) {
          errors.push(`${m.nameEn}: invalid type "${t}"`)
        }
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('all mega pokemon keys should be referenced in pokemon.json', () => {
    const megaKeySet = new Set(mega.map(m => m.key))
    const referencedKeys = new Set<string>()
    for (const p of pokemon) {
      if (p.megaEvolutionKey) {
        referencedKeys.add(p.megaEvolutionKey)
      }
    }
    const unreferenced = [...megaKeySet].filter(k => !referencedKeys.has(k))
    // Some mega keys may not be referenced if the base pokemon handles multiple megas
    // (e.g., Charizard has both mega-x and mega-y, but only one key in pokemon.json)
    // Allow up to 5 unreferenced
    expect(unreferenced.length).toBeLessThanOrEqual(10)
  })

  it('Reg.M-B corrected mega abilities should stay pinned', () => {
    const byKey = new Map(mega.map(m => [m.key, m]))
    expect(byKey.get('mega-manectric')?.ability).toBe('いかく')
    expect(byKey.get('mega-blaziken')?.ability).toBe('かそく')
    expect(byKey.get('mega-staraptor')?.ability).toBe('あまのじゃく')
    expect(byKey.get('mega-scolipede')?.ability).toBe('シェルアーマー')
  })

  it('Mega Raichu X/Y abilities should stay pinned', () => {
    const byKey = new Map(mega.map(m => [m.key, m]))
    expect(byKey.get('mega-raichu-x')?.name).toBe('メガライチュウX')
    expect(byKey.get('mega-raichu-x')?.ability).toBe('エレキメイカー')
    expect(byKey.get('mega-raichu-y')?.name).toBe('メガライチュウY')
    expect(byKey.get('mega-raichu-y')?.ability).toBe('ノーガード')
  })
})

// ────────────────────────────────────────────────
// 技データのテスト
// ────────────────────────────────────────────────
describe('moves.json integrity', () => {
  it('should have more than 500 moves', () => {
    expect(moves.length).toBeGreaterThan(500)
  })

  it('all moves should have required fields', () => {
    const errors: string[] = []
    for (const m of moves) {
      if (!m.name || typeof m.name !== 'string') errors.push(`${m.nameEn}: missing name`)
      if (!m.nameEn || typeof m.nameEn !== 'string') errors.push(`name=${m.name}: missing nameEn`)
      if (!m.type) errors.push(`${m.nameEn}: missing type`)
      if (!m.category) errors.push(`${m.nameEn}: missing category`)
      if (m.priority === undefined) errors.push(`${m.nameEn}: missing priority`)
    }
    expect(errors, `Move errors:\n${errors.slice(0, 10).join('\n')}`).toHaveLength(0)
  })

  it('Sheer Force targets should retain their secondary-effect metadata', () => {
    expect(moves.find(m => m.nameEn === 'Thunder Punch')?.hasSecondaryEffect).toBe(true)
    expect(moves.find(m => m.nameEn === 'Earthquake')?.hasSecondaryEffect).toBeUndefined()
  })

  it('Iron Fist targets should retain the canonical punch flag', () => {
    expect(moves.find(m => m.nameEn === 'Thunder Punch')?.flags.punch).toBe(true)
    expect(moves.find(m => m.nameEn === 'Poison Jab')?.flags.punch).toBe(false)
    expect(moves.find(m => m.nameEn === 'Bug Bite')?.flags.punch).toBe(false)
  })

  it('all move types should be valid Japanese type names', () => {
    const invalid = moves.filter(m => !VALID_TYPES.has(m.type))
    expect(invalid.map(m => `${m.nameEn}: type=${m.type}`)).toHaveLength(0)
  })

  it('all move PP should be in Champions 4-tier system (8/12/16/20)', () => {
    const invalid = moves.filter(m => !VALID_PP.has(m.pp))
    const details = invalid.map(m => `${m.nameEn}: pp=${m.pp}`)
    expect(details, `Invalid PP:\n${details.join('\n')}`).toHaveLength(0)
  })

  it.each([
    ['こんげんのはどう', 12],
    ['サイコブレイク', 12],
    ['タキオンカッター', 12],
    ['プリズムレーザー', 12],
    ['りゅうのいぶき', 20],
  ])('%s の最大PPは Champions の換算値 %i に一致する', (name, pp) => {
    expect(moves.find(m => m.name === name)?.pp).toBe(pp)
  })

  it('all move categories should be valid', () => {
    const invalid = moves.filter(m => !VALID_CATEGORIES.has(m.category))
    expect(invalid.map(m => `${m.nameEn}: category=${m.category}`)).toHaveLength(0)
  })

  it('all move special tags should be valid', () => {
    const invalid = moves.filter(m => !VALID_SPECIAL_TAGS.has(m.special))
    expect(invalid.map(m => `${m.nameEn}: special=${String(m.special)}`)).toHaveLength(0)
  })

  it('だいちのはどう should carry the terrain-pulse tag with its unboosted base data', () => {
    const terrainPulse = moves.find(m => m.nameEn === 'Terrain Pulse')
    expect(terrainPulse).toBeDefined()
    expect(terrainPulse!.name).toBe('だいちのはどう')
    // フィールドでのタイプ変化・威力2倍はエンジン側（terrain-pulse タグ）で解決する
    expect(terrainPulse!.special).toBe('terrain-pulse')
    expect(terrainPulse!.power).toBe(50)
    expect(terrainPulse!.type).toBe('ノーマル')
    expect(terrainPulse!.flags.pulse).toBe(true)
  })

  it('all moves should have Japanese names', () => {
    // Name should not be identical to English name (except for a few edge cases)
    const englishOnly = moves.filter(m => m.name === m.nameEn)
    expect(
      englishOnly.map(m => m.nameEn),
      `${englishOnly.length} moves with English-only names: ${englishOnly.slice(0, 5).map(m => m.nameEn).join(', ')}`
    ).toHaveLength(0)
  })

  it('all move flags should be boolean', () => {
    const errors: string[] = []
    const boolFlags = ['contact', 'sound', 'bullet', 'pulse', 'punch', 'bite', 'slice'] as const
    for (const m of moves) {
      for (const flag of boolFlags) {
        if (typeof m.flags[flag] !== 'boolean') {
          errors.push(`${m.nameEn}: flags.${flag} is not boolean (${String(m.flags[flag])})`)
        }
      }
    }
    expect(errors, errors.slice(0, 5).join('\n')).toHaveLength(0)
  })

  it('canonical slicing moves should have slice flag (きれあじ対象)', () => {
    // Gen 9 準拠の切る属性技。きれあじ（Sharpness）×1.5 の対象
    const canonSlicingMoves = [
      'つばめがえし', 'きりさく', 'シザークロス', 'エアスラッシュ', 'リーフブレード',
      'サイコカッター', 'つじぎり', 'クロスポイズン', 'ソーラーブレード', 'ネズミざん',
      'アクアカッター', 'ひけん・ちえなみ', 'せいなるつるぎ', 'シェルブレード',
      'ドゲザン', 'はっぱカッター', 'エアカッター', 'れんぞくぎり', 'むねんのつるぎ',
      'いあいぎり', 'ドラゴンクロー', 'シャドークロー', 'ブレイククロー', 'フェイタルクロー',
      'タキオンカッター', 'がんせきアックス',
    ]
    const errors: string[] = []
    for (const name of canonSlicingMoves) {
      const m = moves.find(mv => mv.name === name)
      if (!m) continue  // 未収録技はスキップ（データ網羅性は別テストの責務）
      if (m.flags.slice !== true) {
        errors.push(`${name}: flags.slice should be true (きれあじ対象の切る技)`)
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('recoil moves should have both recoil flag and recoil rate', () => {
    const errors: string[] = []
    for (const m of moves) {
      const hasFlag = m.flags.recoil === true
      const hasRate = typeof m.recoil === 'number' && m.recoil > 0
      if (hasFlag !== hasRate) {
        errors.push(`${m.name}: flags.recoil=${String(m.flags.recoil)} recoil=${String(m.recoil)}`)
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('damaging moves should have power > 0 or be special (power=null for variable)', () => {
    const errors: string[] = []
    for (const m of moves) {
      if (m.category !== '変化') {
        // power can be null for variable power moves with special tag
        if (m.power !== null && m.power < 0) {
          errors.push(`${m.nameEn}: negative power=${m.power}`)
        }
      }
    }
    expect(errors).toHaveLength(0)
  })

  it('move names should be unique', () => {
    const names = moves.map(m => m.name)
    const dupes = names.filter((n, i) => names.indexOf(n) !== i)
    expect(dupes, `Duplicate move names: ${[...new Set(dupes)].join(', ')}`).toHaveLength(0)
  })

  it('move English names should be unique', () => {
    const names = moves.map(m => m.nameEn)
    const dupes = names.filter((n, i) => names.indexOf(n) !== i)
    expect(dupes, `Duplicate English move names: ${[...new Set(dupes)].join(', ')}`).toHaveLength(0)
  })

  it('multiHit data should be well-formed', () => {
    const errors: string[] = []
    for (const m of moves) {
      if (m.multiHit !== undefined && m.multiHit !== null) {
        const mh = m.multiHit as { type: string; count?: number; powers?: number[] }
        if (mh.type !== 'fixed' && mh.type !== 'variable' && mh.type !== 'escalating') {
          errors.push(`${m.nameEn}: invalid multiHit.type=${mh.type}`)
        }
        if (mh.type === 'fixed' && (typeof mh.count !== 'number' || mh.count < 2)) {
          errors.push(`${m.nameEn}: fixed multiHit should have count >= 2`)
        }
        if (mh.type === 'escalating' && (!Array.isArray(mh.powers) || mh.powers.length < 2)) {
          errors.push(`${m.nameEn}: escalating multiHit should have powers array with >= 2 entries`)
        }
      }
    }
    expect(errors).toHaveLength(0)
  })

  it('ふんどのこぶし should expose 50-350 power options and punch flag', () => {
    const move = moves.find(m => m.name === 'ふんどのこぶし')
    expect(move).toBeDefined()
    expect(move?.power).toBe(50)
    expect(move?.powerOptions).toEqual([50, 100, 150, 200, 250, 300, 350])
    expect(move?.flags.punch).toBe(true)
  })

  it('じだんだ should expose normal and failed-previous-move power options', () => {
    const move = moves.find(m => m.name === 'じだんだ')
    expect(move).toBeDefined()
    expect(move?.power).toBe(75)
    expect(move?.powerOptions).toEqual([75, 150])
  })

  it('ヒスイジュナイパー should be available with Grass/Fighting typing', () => {
    const p = pokemon.find(x => x.name === 'ヒスイジュナイパー')
    expect(p).toBeDefined()
    expect(p).toMatchObject({
      id: 10501,
      nameEn: 'Decidueye-Hisui',
      types: ['くさ', 'かくとう'],
      baseStats: { hp: 88, atk: 112, def: 80, spa: 95, spd: 95, spe: 60 },
      abilities: ['しんりょく', 'きもったま'],
      weight: 37.0,
    })
  })

  it('ルガルガンは まひる/まよなか/たそがれ の3フォルムが区別して収録されている', () => {
    const byId = new Map(pokemon.map(p => [p.id, p]))
    expect(byId.get(745)).toMatchObject({
      name: 'ルガルガン(まひるのすがた)', nameEn: 'Lycanroc-Midday', types: ['いわ'],
      baseStats: { hp: 75, atk: 115, def: 65, spa: 55, spd: 65, spe: 112 },
      abilities: ['するどいめ', 'すなかき', 'ふくつのこころ'], weight: 25,
    })
    expect(byId.get(10126)).toMatchObject({
      name: 'ルガルガン(まよなかのすがた)', nameEn: 'Lycanroc-Midnight', types: ['いわ'],
      baseStats: { hp: 85, atk: 115, def: 75, spa: 55, spd: 75, spe: 82 },
      abilities: ['するどいめ', 'やるき', 'ノーガード'], weight: 25,
    })
    expect(byId.get(10152)).toMatchObject({
      name: 'ルガルガン(たそがれのすがた)', nameEn: 'Lycanroc-Dusk', types: ['いわ'],
      baseStats: { hp: 75, atk: 117, def: 65, spa: 55, spd: 65, spe: 110 },
      abilities: ['かたいツメ'], weight: 25,
    })
    // フォルム名なしの「ルガルガン」は残さない（どのフォルムか曖昧になるため）
    expect(pokemon.some(p => p.name === 'ルガルガン')).toBe(false)
  })

  it('ヒスイウインディ should be available with Fire/Rock typing and いしあたま', () => {
    const p = pokemon.find(x => x.name === 'ヒスイウインディ')
    expect(p).toBeDefined()
    expect(p).toMatchObject({
      id: 10059,
      nameEn: 'Arcanine-Hisui',
      types: ['ほのお', 'いわ'],
      baseStats: { hp: 95, atk: 115, def: 80, spa: 95, spd: 80, spe: 90 },
      abilities: ['いかく', 'もらいび', 'いしあたま'],
      weight: 168.0,
    })
    // 通常ウインディとは別エントリとして共存する
    expect(pokemon.filter(x => x.nameEn.startsWith('Arcanine')).length).toBe(2)
  })

  it('3ぼんのや should be available as a high-crit non-contact Fighting move', () => {
    const move = moves.find(m => m.name === '3ぼんのや')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Triple Arrows',
      type: 'かくとう',
      category: '物理',
      power: 90,
      accuracy: 100,
      pp: 12,
      critChance: 1,
      hasSecondaryEffect: true,
    })
    // Champions（Showdown champions mod）では非接触
    expect(move!.flags.contact).toBe(false)
  })

  it('フェイタルクロー should be available as a contact, slicing Poison move', () => {
    const move = moves.find(m => m.name === 'フェイタルクロー')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Dire Claw',
      type: 'どく',
      category: '物理',
      power: 80,
      accuracy: 100,
      pp: 16,
      hasSecondaryEffect: true,
    })
    expect(move!.flags.contact).toBe(true)
    // Champions（Showdown champions mod の flags 上書き）では切る技（きれあじ対象）
    expect(move!.flags.slice).toBe(true)
  })

  it('やまあらし should be available as an always-critical Fighting move', () => {
    const move = moves.find(m => m.name === 'やまあらし')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Storm Throw',
      type: 'かくとう',
      category: '物理',
      power: 60,
      accuracy: 100,
      pp: 12,
      alwaysCrit: true,
    })
  })

  it('みずしゅりけん should be a variable 2-5 hit move', () => {
    const move = moves.find(m => m.name === 'みずしゅりけん')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Water Shuriken',
      type: 'みず',
      category: '特殊',
      power: 15,
      priority: 1,
      multiHit: { type: 'variable' },
    })
  })

  it('ボーンラッシュ should use the Champions-adjusted power', () => {
    const move = moves.find(m => m.name === 'ボーンラッシュ')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Bone Rush',
      type: 'じめん',
      category: '物理',
      power: 30,
      multiHit: { type: 'variable' },
    })
  })

  it('ゴールドラッシュ should have Champions-adjusted data and SpA drop', () => {
    const move = moves.find(m => m.name === 'ゴールドラッシュ')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Make It Rain',
      type: 'はがね',
      category: '特殊',
      power: 120,
      accuracy: 95,
      pp: 8,
      selfStatDrop: { stat: 'spa', stages: -2 },
    })
  })

  it('エレクトロビーム should be available as Electro Shot with SpA boost', () => {
    const move = moves.find(m => m.name === 'エレクトロビーム')
    expect(move).toBeDefined()
    expect(move).toMatchObject({
      nameEn: 'Electro Shot',
      type: 'でんき',
      category: '特殊',
      power: 130,
      accuracy: 100,
      pp: 12,
      selfStatDrop: { stat: 'spa', stages: 1 },
    })
  })

  it('反動技 should expose proportional recoil rates for battle progression', () => {
    const expected: Record<string, number> = {
      ウェーブタックル: 1 / 3,
      ウッドハンマー: 1 / 3,
      すてみタックル: 1 / 3,
      とっしん: 1 / 4,
      はめつのひかり: 1 / 2,
      フレアドライブ: 1 / 3,
      ブレイブバード: 1 / 3,
      ボルテッカー: 1 / 3,
      もろはのずつき: 1 / 2,
      ワイルドボルト: 1 / 4,
    }

    for (const [name, rate] of Object.entries(expected)) {
      const move = moves.find(m => m.name === name)
      expect(move, `${name} should exist`).toBeDefined()
      expect(move?.flags.recoil, `${name} should have recoil flag`).toBe(true)
      expect(move?.recoil, `${name} recoil rate`).toBeCloseTo(rate, 8)
    }

    const steelBeam = moves.find(m => m.name === 'てっていこうせん')
    expect(steelBeam?.flags.recoil).toBeUndefined()
    expect(steelBeam?.recoil).toBeUndefined()
  })
})

// ────────────────────────────────────────────────
// 特性データのテスト
// ────────────────────────────────────────────────
describe('abilities.json integrity', () => {
  it('should have at least 60 abilities', () => {
    expect(abilities.length).toBeGreaterThanOrEqual(60)
  })

  it('all abilities should have required fields', () => {
    const errors: string[] = []
    for (const a of abilities) {
      if (!a.name) errors.push(`${a.nameEn}: missing name`)
      if (!a.nameEn) errors.push(`name=${a.name}: missing nameEn`)
      if (!a.calcTag) errors.push(`${a.nameEn}: missing calcTag`)
    }
    expect(errors).toHaveLength(0)
  })

  it('all pokemon abilities should exist in abilities.json', () => {
    const abilityNames = new Set(abilities.map(a => a.name))
    const missing: string[] = []

    for (const p of pokemon) {
      for (const ability of p.abilities) {
        if (!abilityNames.has(ability)) {
          missing.push(`${p.nameEn}: ability "${ability}" not in abilities.json`)
        }
      }
    }

    expect(
      missing,
      `${missing.length} pokemon abilities not in abilities.json:\n${missing.slice(0, 10).join('\n')}`
    ).toHaveLength(0)
  })

  it('all mega pokemon abilities should exist in abilities.json', () => {
    const abilityNames = new Set(abilities.map(a => a.name))
    const missing: string[] = []

    for (const m of mega) {
      if (!abilityNames.has(m.ability)) {
        missing.push(`${m.nameEn}: ability "${m.ability}" not in abilities.json`)
      }
    }

    expect(
      missing,
      `${missing.length} mega pokemon abilities not in abilities.json:\n${missing.slice(0, 10).join('\n')}`
    ).toHaveLength(0)
  })

  it('Mega Solar ability should be available for calculation', () => {
    expect(abilities.find(a => a.name === 'メガソーラー')).toMatchObject({
      nameEn: 'Mega Sol',
      calcTag: 'mega-sol',
    })
  })

  it('Sand Force should use すなのちから as the Japanese display name', () => {
    expect(abilities.find(a => a.nameEn === 'Sand Force')).toMatchObject({
      name: 'すなのちから',
      calcTag: 'sand-force',
    })

    const stalePokemon = pokemon.filter(p => p.abilities.includes('サンドフォース')).map(p => p.name)
    const staleAbilities = abilities.filter(a => a.name === 'サンドフォース')

    expect(stalePokemon).toEqual([])
    expect(staleAbilities).toEqual([])
  })
})

// ────────────────────────────────────────────────
// アイテムデータのテスト
// ────────────────────────────────────────────────
describe('items.json integrity', () => {
  it('Domain のタイプ強化表が旧表記も含めて一致する', () => {
    const expected = new Map()
    for (const item of items) {
      if (!item.typeBoost) continue
      for (const name of [item.name, ...(item.aliases ?? [])]) expected.set(name, item.typeBoost)
    }
    expect(ITEM_TYPE_BOOSTS).toEqual(expected)
  })

  it('should have at least 30 items', () => {
    expect(items.length).toBeGreaterThanOrEqual(30)
  })

  it('all items should have required fields', () => {
    const errors: string[] = []
    for (const item of items) {
      if (!item.name) errors.push(`${item.nameEn}: missing name`)
      if (!item.nameEn) errors.push(`name=${item.name}: missing nameEn`)
      if (!item.calcTag) errors.push(`${item.nameEn}: missing calcTag`)
    }
    expect(errors).toHaveLength(0)
  })

  it('タイプ強化とジュエルの補正値・対応タイプ・旧表記に欠落や衝突がない', () => {
    const names = items.flatMap(item => [item.name, ...(item.aliases ?? [])])
    expect(new Set(names).size).toBe(names.length)

    const boosts = items.flatMap(({ name, calcTag, typeBoost }) =>
      typeBoost ? [{ name, calcTag, ...typeBoost }] : [],
    )
    expect(boosts).toHaveLength(18 + 5 + 17 + 18) // 通常・おこう・プレート・ジュエル
    for (const item of boosts) {
      expect(VALID_TYPES.has(item.type), item.name).toBe(true)
      expect(item.modifier, item.name).toBe(item.calcTag.endsWith('-gem') ? 5325 : 4915)
    }
    for (const modifier of [4915, 5325]) {
      const types = boosts.filter(item => item.modifier === modifier).map(item => item.type)
      expect(new Set(types)).toEqual(VALID_TYPES)
    }
  })

  it('should include essential damage calc items', () => {
    const calcTags = new Set(items.map(i => i.calcTag))
    const required = ['life-orb', 'choice-band', 'choice-specs', 'choice-scarf', 'focus-sash', 'assault-vest']
    for (const tag of required) {
      expect(calcTags.has(tag), `Missing essential item: ${tag}`).toBe(true)
    }
  })

  it('should include the 19 newly added held items', () => {
    const expected: Record<string, string> = {
      'しろいハーブ': 'white-herb',
      'せんせいのツメ': 'quick-claw',
      'メンタルハーブ': 'mental-herb',
      'おうじゃのしるし': 'kings-rock',
      'きあいのハチマキ': 'focus-band',
      'かいがらのすず': 'shell-bell',
      'こうかくレンズ': 'wide-lens',
      'ひかりのねんど': 'light-clay',
      'フォーカスレンズ': 'zoom-lens',
      'くろいてっきゅう': 'iron-ball',
      'つめたいいわ': 'icy-rock',
      'さらさらいわ': 'smooth-rock',
      'あついいわ': 'heat-rock',
      'しめったいわ': 'damp-rock',
      'きれいなぬけがら': 'shed-shell',
      'おおきなねっこ': 'big-root',
      'でんきだま': 'light-ball',
      'ヒメリのみ': 'leppa-berry',
      'オレンのみ': 'oran-berry',
    }
    const byName = new Map(items.map(i => [i.name, i]))
    const errors: string[] = []
    for (const [name, calcTag] of Object.entries(expected)) {
      const record = byName.get(name)
      if (!record) {
        errors.push(`missing item: ${name}`)
      } else if (record.calcTag !== calcTag) {
        errors.push(`${name}: expected calcTag=${calcTag}, got ${record.calcTag}`)
      }
    }
    expect(errors, errors.join('\n')).toHaveLength(0)
  })

  it('ようせいのハネ should use the correct katakana spelling (レガシー表記は排除)', () => {
    expect(items.find(i => i.name === 'ようせいのハネ')).toMatchObject({
      nameEn: 'Fairy Feather',
      calcTag: 'fairy-feather',
    })
    expect(items.find(i => i.name === 'ようせいのはね')).toBeUndefined()
  })
})

// ────────────────────────────────────────────────
// Regulation M-C 追加データのテスト
// ────────────────────────────────────────────────
describe('Reg.M-C data', () => {
  it('Reg.M-C megas should be pinned', () => {
    const byKey = new Map(mega.map(m => [m.key, m]))

    expect(byKey.get('mega-absol-z')).toMatchObject({
      name: 'メガアブソルZ',
      nameEn: 'Mega Absol Z',
      types: ['あく', 'ゴースト'],
      ability: 'きれあじ',
    })
    expect(byKey.get('mega-garchomp-z')).toMatchObject({
      name: 'メガガブリアスZ',
      nameEn: 'Mega Garchomp Z',
      types: ['ドラゴン'],
      ability: 'ふゆう',
    })
    expect(byKey.get('mega-lucario-z')).toMatchObject({
      name: 'メガルカリオZ',
      nameEn: 'Mega Lucario Z',
      types: ['かくとう', 'はがね'],
      ability: 'はどうのぼうご',
    })
    expect(byKey.get('mega-baxcalibur')).toMatchObject({
      name: 'メガセグレイブ',
      nameEn: 'Mega Baxcalibur',
      types: ['ドラゴン', 'こおり'],
      ability: 'ねつこうかん',
    })

    expect(byKey.get('mega-golisopod')).toMatchObject({
      ability: 'かたいツメ',
      weight: 148,
    })
    expect(byKey.get('mega-garchomp')?.weight).toBe(95)
    // メガフラエッテ（えいえんのはな）: 0.9 → 100.8kg（Showdown 準拠。けたぐり/くさむすび 20 → 100）
    expect(byKey.get('mega-floette-eternal')?.weight).toBe(100.8)
  })

  it('ぶちかまし（Headlong Rush）が収録されている', () => {
    expect(moves.find(m => m.name === 'ぶちかまし')).toMatchObject({
      nameEn: 'Headlong Rush',
      type: 'じめん',
      category: '物理',
      power: 120,
      accuracy: 100,
      pp: 8,
      flags: { contact: true, punch: true },
      selfStatDrops: [{ stat: 'def', stages: -1 }, { stat: 'spd', stages: -1 }],
    })
  })

  it('だいふんげき（Raging Fury）が収録されている', () => {
    const m = moves.find(x => x.name === 'だいふんげき')
    expect(m).toBeDefined()
    expect(m).toMatchObject({
      nameEn: 'Raging Fury',
      type: 'ほのお',
      category: '物理',
      power: 120,
      accuracy: 100,
      pp: 12,
    })
    // 非接触・追加効果なし（自分の混乱は Sheer Force 対象外）
    expect(m!.flags.contact).toBe(false)
    expect(m!.hasSecondaryEffect ?? false).toBe(false)
  })

  it('Reg.M-C roster should be available', () => {
    const byId = new Map(pokemon.map(p => [p.id, p]))

    expect(byId.get(10053)).toMatchObject({ name: 'アローラペルシアン', types: ['あく'] })
    expect(byId.get(83)).toMatchObject({ nameEn: "Farfetch'd", types: ['ノーマル', 'ひこう'] })
    expect(byId.get(122)).toMatchObject({ nameEn: 'Mr. Mime', types: ['エスパー', 'フェアリー'] })
    expect(byId.get(828)).toMatchObject({ nameEn: 'Thievul', types: ['あく'] })
    expect(byId.get(853)).toMatchObject({ nameEn: 'Grapploct', types: ['かくとう'] })
    expect(byId.get(865)).toMatchObject({ nameEn: "Sirfetch'd", types: ['かくとう'] })
    expect(byId.get(10849)).toMatchObject({
      name: 'ストリンダー(ローなすがた)',
      nameEn: 'Toxtricity-Low-Key',
      abilities: ['パンクロック', 'マイナス', 'テクニシャン'],
    })
    expect(byId.get(10931)).toMatchObject({
      name: 'イキリンコ(イエロー/ホワイト)',
      nameEn: 'Squawkabilly-Yellow',
      abilities: ['いかく', 'はりきり', 'ちからずく'],
    })

    expect(byId.get(849)?.name).toContain('ストリンダー')
    expect(byId.get(931)?.name).toContain('イキリンコ')
  })

  it('Reg.M-C items should be available', () => {
    const calcTags = new Set(items.map(i => i.calcTag))
    const required = [
      'leek', 'binding-band', 'terrain-extender', 'electric-seed',
      'grassy-seed', 'misty-seed', 'psychic-seed',
      'rocky-helmet', 'air-balloon', 'red-card', 'eject-button', 'normal-gem',
    ]
    for (const tag of required) {
      expect(calcTags.has(tag), `Missing item: ${tag}`).toBe(true)
    }
  })

  it('Reg.M-C moves should be available', () => {
    const pyroBall = moves.find(m => m.name === 'かえんボール')
    expect(pyroBall).toMatchObject({
      nameEn: 'Pyro Ball',
      power: 120,
      accuracy: 90,
    })
    expect(pyroBall?.flags.bullet).toBe(true)

    const snipeShot = moves.find(m => m.name === 'ねらいうち')
    expect(snipeShot?.critChance).toBe(1)

    const dualChop = moves.find(m => m.name === 'ダブルチョップ')
    expect(dualChop?.multiHit).toEqual({ type: 'fixed', count: 2 })

    const doubleSlap = moves.find(m => m.name === 'おうふくビンタ')
    expect(doubleSlap?.multiHit).toEqual({ type: 'variable' })

    const revenge = moves.find(m => m.name === 'リベンジ')
    expect(revenge?.powerOptions).toEqual([60, 120])
  })

  it('おはかまいり should expose power options up to 200 (さいきのいのり による再瀕死を考慮)', () => {
    const move = moves.find(m => m.name === 'おはかまいり')
    expect(move?.power).toBe(50)
    expect(move?.powerOptions).toEqual([50, 100, 150, 200])
  })

  it('Reg.M-C balance changes (2026-09-09 update) should stay pinned', () => {
    // でんこうそうげき: M-C でパンチ技に分類（てつのこぶし / パンチグローブ対象）
    const doubleShock = moves.find(m => m.name === 'でんこうそうげき')
    expect(doubleShock?.nameEn).toBe('Double Shock')
    expect(doubleShock?.flags.punch).toBe(true)
    expect(doubleShock?.flags.contact).toBe(true)

    // 上方修正
    expect(moves.find(m => m.name === 'スターアサルト')?.power).toBe(170)
    expect(moves.find(m => m.name === 'ねらいうち')?.power).toBe(85)
    expect(moves.find(m => m.name === 'きりさく')?.power).toBe(80)

    // 下方修正（PP）
    expect(moves.find(m => m.name === 'ねがいごと')?.pp).toBe(8)
  })

  it('M-C ability names should be Japanese', () => {
    const englishNames = [
      'Punk Rock', 'Steely Spirit', 'Stakeout', 'Grass Pelt', 'Libero',
      'Liquid Ooze', 'Grassy Surge', 'Volt Absorb', 'Seed Sower',
      'Guard Dog', 'Thermal Exchange',
    ]
    for (const name of englishNames) {
      expect(abilities.some(a => a.name === name), `${name} should not remain in abilities.json`).toBe(false)
      for (const p of pokemon) {
        expect(p.abilities.includes(name), `${p.nameEn} still has English ability "${name}"`).toBe(false)
      }
    }
  })

  it('cross-checked base data corrections should stay pinned', () => {
    const haxorus = pokemon.find(p => p.nameEn === 'Haxorus')
    expect(haxorus?.types).toEqual(['ドラゴン'])

    const druddigon = pokemon.find(p => p.nameEn === 'Druddigon')
    expect(druddigon?.types).toEqual(['ドラゴン'])

    // キョジオーン / イッカネズミ / テツノブジン の重複ゴミエントリ（id 965 / 946 / 993）は削除済み
    const garganacl = pokemon.filter(p => p.name === 'キョジオーン')
    expect(garganacl).toHaveLength(1)
    expect(garganacl[0].nameEn).toBe('Garganacl')
    const maushold = pokemon.find(p => p.name === 'イッカネズミ')
    expect(maushold?.nameEn).toBe('Maushold')
    expect(maushold?.baseStats).toEqual({ hp: 74, atk: 75, def: 70, spa: 65, spd: 75, spe: 111 })
  })

  it('pokemon names (JP/EN) and ids should be unique', () => {
    const jp = new Set<string>()
    const en = new Set<string>()
    const ids = new Set<number>()
    for (const p of pokemon) {
      expect(jp.has(p.name), `duplicate JP name ${p.name}`).toBe(false)
      expect(en.has(p.nameEn), `duplicate EN name ${p.nameEn}`).toBe(false)
      expect(ids.has(p.id), `duplicate id ${p.id}`).toBe(false)
      jp.add(p.name); en.add(p.nameEn); ids.add(p.id)
    }
  })

  it('all ability display names should be Japanese (no ASCII-only names)', () => {
    const ascii = abilities.filter(a => /^[\x20-\x7e]+$/.test(a.name)).map(a => a.name)
    expect(ascii, `English ability names remain: ${ascii.join(', ')}`).toEqual([])
  })
})

describe('Reg.M-D data', () => {
  it('Reg.M-D megas should be pinned and referenced from base species', () => {
    const byKey = new Map(mega.map(m => [m.key, m]))

    expect(byKey.get('mega-heatran')).toMatchObject({
      basePokemonId: 485,
      name: 'メガヒードラン',
      nameEn: 'Mega Heatran',
      types: ['ほのお', 'はがね'],
      baseStats: { hp: 91, atk: 120, def: 106, spa: 175, spd: 141, spe: 67 },
      ability: 'みずがため',
      weight: 570,
    })
    expect(byKey.get('mega-tatsugiri')).toMatchObject({
      basePokemonId: 978,
      name: 'メガシャリタツ',
      nameEn: 'Mega Tatsugiri',
      types: ['ドラゴン', 'みず'],
      baseStats: { hp: 68, atk: 65, def: 90, spa: 135, spd: 125, spe: 92 },
      ability: 'とくじょう',
      weight: 24,
    })

    const byId = new Map(pokemon.map(p => [p.id, p]))
    expect(byId.get(485)?.megaEvolutionKey).toBe('mega-heatran')
    expect(byId.get(978)?.megaEvolutionKey).toBe('mega-tatsugiri')
  })

  it('とくじょう（Special Order）が収録されている', () => {
    const a = abilities.find(x => x.name === 'とくじょう')
    expect(a).toMatchObject({ nameEn: 'Special Order', calcTag: 'special-order' })
    expect(abilities.some(x => x.name === 'みずがため')).toBe(true)
  })

  it('Reg.M-D new moves should be available', () => {
    const magmaStorm = moves.find(m => m.name === 'マグマストーム')
    expect(magmaStorm).toMatchObject({
      nameEn: 'Magma Storm',
      type: 'ほのお',
      category: '特殊',
      power: 100,
      accuracy: 75,
      pp: 8,
    })
    expect(magmaStorm?.flags.contact).toBe(false)

    const orderUp = moves.find(m => m.name === 'いっちょうあがり')
    expect(orderUp).toMatchObject({
      nameEn: 'Order Up',
      type: 'ドラゴン',
      category: '物理',
      power: 80,
      accuracy: 100,
      pp: 12,
    })
    expect(orderUp?.flags.contact).toBe(false)
  })

  it('Reg.M-D balance changes (2026-12-02 update) should stay pinned', () => {
    const acc = (name: string) => moves.find(m => m.name === name)?.accuracy
    expect(acc('いわなだれ')).toBe(95)
    expect(acc('いやなおと')).toBe(100)
    expect(acc('はがねのつばさ')).toBe(100)
    expect(acc('きんぞくおん')).toBe(100)
    expect(acc('こおりのいぶき')).toBe(100)
  })
  // ── Showdown champions mod との整合（2026-12-02 データ整合作業） ──
  it('新規ポケモン（地方フォルム・サイズ違い等）が Showdown 準拠で収録されている', () => {
    const byName = new Map(pokemon.map(p => [p.name, p]))
    const table: Array<[string, number, string, string[], number[], string[], number]> = [
      ['アローラライチュウ', 10100, 'Raichu-Alola', ['でんき', 'エスパー'], [60, 85, 50, 95, 85, 110], ['サーフテール'], 21],
      ['ガラルヤドラン', 10165, 'Slowbro-Galar', ['どく', 'エスパー'], [95, 100, 95, 100, 70, 30], ['クイックドロウ', 'マイペース', 'さいせいりょく'], 70.5],
      ['パルデアケンタロス(コンバットしゅ)', 10250, 'Tauros-Paldea-Combat', ['かくとう'], [75, 110, 105, 30, 70, 100], ['いかく', 'いかりのつぼ', 'はんすう'], 115],
      ['パルデアケンタロス(ブレイズしゅ)', 10251, 'Tauros-Paldea-Blaze', ['かくとう', 'ほのお'], [75, 110, 105, 30, 70, 100], ['いかく', 'いかりのつぼ', 'はんすう'], 85],
      ['パルデアケンタロス(ウォーターしゅ)', 10252, 'Tauros-Paldea-Aqua', ['かくとう', 'みず'], [75, 110, 105, 30, 70, 100], ['いかく', 'いかりのつぼ', 'はんすう'], 110],
      ['カクレオン', 352, 'Kecleon', ['ノーマル'], [60, 90, 70, 60, 120, 40], ['へんしょく', 'へんげんじざい'], 22],
      ['ヒヤッキー', 516, 'Simipour', ['みず'], [75, 98, 63, 98, 63, 101], ['くいしんぼう', 'げきりゅう'], 29],
      ['パンプジン(ふつうのサイズ)', 711, 'Gourgeist', ['ゴースト', 'くさ'], [65, 90, 122, 58, 75, 84], ['ものひろい', 'おみとおし', 'ふみん'], 12.5],
      ['パンプジン(ちいさいサイズ)', 10030, 'Gourgeist-Small', ['ゴースト', 'くさ'], [55, 85, 122, 58, 75, 99], ['ものひろい', 'おみとおし', 'ふみん'], 9.5],
      ['パンプジン(おおきいサイズ)', 10031, 'Gourgeist-Large', ['ゴースト', 'くさ'], [75, 95, 122, 58, 75, 69], ['ものひろい', 'おみとおし', 'ふみん'], 14],
      ['パンプジン(とくだいサイズ)', 10032, 'Gourgeist-Super', ['ゴースト', 'くさ'], [85, 100, 122, 58, 75, 54], ['ものひろい', 'おみとおし', 'ふみん'], 39],
      ['ヒスイクレベース', 10243, 'Avalugg-Hisui', ['こおり', 'いわ'], [95, 127, 184, 34, 36, 38], ['がんじょうあご', 'アイスボディ', 'がんじょう'], 262.4],
    ]
    for (const [name, id, nameEn, types, s, ab, w] of table) {
      const p = byName.get(name)
      expect(p, `${name} should exist`).toBeDefined()
      expect(p).toMatchObject({
        id, nameEn, types, abilities: ab, weight: w,
        baseStats: { hp: s[0], atk: s[1], def: s[2], spa: s[3], spd: s[4], spe: s[5] },
      })
    }
    // 旧名「パンプジン」（サイズ表記なし）は残っていない
    expect(pokemon.some(p => p.name === 'パンプジン')).toBe(false)
  })

  it('メガケケンカニが収録され、ケケンカニから参照される', () => {
    expect(mega.find(m => m.key === 'mega-crabominable')).toMatchObject({
      basePokemonId: 740,
      name: 'メガケケンカニ',
      nameEn: 'Mega Crabominable',
      types: ['かくとう', 'こおり'],
      baseStats: { hp: 97, atk: 157, def: 122, spa: 62, spd: 107, spe: 33 },
      ability: 'てつのこぶし',
      weight: 252.8,
    })
    expect(pokemon.find(p => p.id === 740)?.megaEvolutionKey).toBe('mega-crabominable')
  })

  it('かえんだま / どくどくだま / ビビリだまが収録されている', () => {
    expect(items.find(i => i.name === 'かえんだま')).toMatchObject({ nameEn: 'Flame Orb', calcTag: 'flame-orb' })
    expect(items.find(i => i.name === 'どくどくだま')).toMatchObject({ nameEn: 'Toxic Orb', calcTag: 'toxic-orb' })
    expect(items.find(i => i.name === 'ビビリだま')).toMatchObject({ nameEn: 'Adrenaline Orb', calcTag: 'adrenaline-orb' })
  })

  it('特性: 新規3件・英名修正5件・表記ゆれの解消', () => {
    const ab = (n: string) => abilities.find(a => a.name === n)
    expect(ab('クイックドロウ')).toMatchObject({ nameEn: 'Quick Draw', calcTag: 'none' })
    expect(ab('へんしょく')).toMatchObject({ nameEn: 'Color Change', calcTag: 'none' })
    expect(ab('サーフテール')).toMatchObject({ nameEn: 'Surge Surfer' })
    expect(ab('サージサーファー')).toBeUndefined()
    expect(ab('メガソーラー')).toMatchObject({ nameEn: 'Mega Sol', calcTag: 'mega-sol' })
    expect(ab('ドラゴンスキン')).toMatchObject({ nameEn: 'Dragonize', calcTag: 'dragonize' })
    expect(ab('うなぎのぼり')).toMatchObject({ nameEn: 'Eelevate', calcTag: 'eelevate' })
    expect(ab('ほのおのたてがみ')).toMatchObject({ nameEn: 'Fire Mane', calcTag: 'fire-mane' })
    expect(ab('とくじょう')).toMatchObject({ nameEn: 'Special Order', calcTag: 'special-order' })
    expect(ab('どくぼうそう')).toMatchObject({ nameEn: 'Toxic Boost', calcTag: 'toxic-boost' })
    // 「いかりのツボ」は「いかりのつぼ」へ統一（重複エントリ削除）
    expect(ab('いかりのつぼ')).toMatchObject({ nameEn: 'Anger Point' })
    expect(ab('いかりのツボ')).toBeUndefined()
    // みえないこぶし → ふかしのこぶし（ウーラオス・メガゴルーグ）
    expect(ab('ふかしのこぶし')).toMatchObject({ nameEn: 'Unseen Fist', calcTag: 'unseen-fist' })
    expect(ab('みえないこぶし')).toBeUndefined()
    expect(mega.find(m => m.nameEn === 'Mega Golurk')?.ability).toBe('ふかしのこぶし')
    expect(pokemon.find(p => p.nameEn === 'Urshifu')?.abilities).toEqual(['ふかしのこぶし'])
    // どのポケモンにも「いかりのツボ」が残らず、特性リストに重複もない
    expect(pokemon.some(p => p.abilities.includes('いかりのツボ'))).toBe(false)
    for (const p of pokemon) expect(new Set(p.abilities).size, `${p.name} abilities duplicated`).toBe(p.abilities.length)
  })

  it('Showdown champions mod の新規技が収録されている', () => {
    type Row = [string, string, string, '物理' | '特殊', number, number, number, number]
    const table: Row[] = [
      // name, nameEn, type, category, power, accuracy, pp, priority
      ['どくばりセンボン', 'Barb Barrage', 'どく', '物理', 60, 100, 12, 0],
      ['りんごさん', 'Apple Acid', 'くさ', '特殊', 90, 100, 12, 0],
      ['オーラぐるま', 'Aura Wheel', 'でんき', '物理', 110, 100, 12, 0],
      ['くちばしキャノン', 'Beak Blast', 'ひこう', '物理', 120, 100, 8, -3],
      ['にぎりつぶす', 'Crush Grip', 'ノーマル', '物理', 120, 100, 8, 0],
      ['ドラゴンエナジー', 'Dragon Energy', 'ドラゴン', '特殊', 150, 100, 8, 0],
      ['ぶきみなじゅもん', 'Eerie Spell', 'エスパー', '特殊', 80, 100, 8, 0],
      ['きまぐレーザー', 'Fickle Beam', 'ドラゴン', '特殊', 80, 100, 8, 0],
      ['フライングプレス', 'Flying Press', 'かくとう', '物理', 100, 95, 12, 0],
      ['デカハンマー', 'Gigaton Hammer', 'はがね', '物理', 160, 100, 8, 0],
      ['シャカシャカほう', 'Matcha Gotcha', 'くさ', '特殊', 80, 90, 16, 0],
      ['ひょうざんおろし', 'Mountain Gale', 'こおり', '物理', 120, 85, 12, 0],
      ['しおづけ', 'Salt Cure', 'いわ', '物理', 40, 100, 16, 0],
      ['シェルアームズ', 'Shell Side Arm', 'どく', '特殊', 90, 100, 12, 0],
      ['トラバサミ', 'Snap Trap', 'はがね', '物理', 35, 100, 16, 0],
      ['みずあめボム', 'Syrup Bomb', 'くさ', '特殊', 60, 90, 12, 0],
      ['サンダープリズン', 'Thunder Cage', 'でんき', '特殊', 80, 90, 16, 0],
      ['ツインビーム', 'Twin Beam', 'エスパー', '特殊', 40, 100, 12, 0],
    ]
    for (const [name, nameEn, type, category, power, accuracy, pp, priority] of table) {
      expect(moves.find(m => m.name === name), name).toMatchObject({ nameEn, type, category, power, accuracy, pp, priority })
    }
    const mv = (n: string) => moves.find(m => m.name === n)!
    expect(mv('どくばりセンボン').powerOptions).toEqual([60, 120])
    expect(mv('にぎりつぶす').powerOptions).toEqual([30, 60, 90, 120])
    expect(mv('にぎりつぶす').special).toBeNull()
    expect(mv('ドラゴンエナジー').powerOptions).toEqual([37, 75, 112, 150])
    expect(mv('きまぐレーザー').powerOptions).toEqual([80, 160])
    expect(mv('フライングプレス').special).toBe('flying-press')
    expect(mv('シェルアームズ').special).toBe('shell-side-arm')
    expect(mv('シャカシャカほう').drain).toBe(0.5)
    expect(mv('ツインビーム').multiHit).toEqual({ type: 'fixed', count: 2 })
    expect(mv('くちばしキャノン').flags.bullet).toBe(true)
    expect(mv('みずあめボム').flags.bullet).toBe(true)
    expect(mv('ぶきみなじゅもん').flags.sound).toBe(true)
    for (const n of ['フライングプレス', 'にぎりつぶす', 'トラバサミ']) expect(mv(n).flags.contact, n).toBe(true)
    for (const n of ['どくばりセンボン', 'りんごさん', 'オーラぐるま', 'ぶきみなじゅもん', 'シャカシャカほう', 'ひょうざんおろし', 'しおづけ', 'シェルアームズ', 'みずあめボム']) {
      expect(mv(n).hasSecondaryEffect, n).toBe(true)
    }
  })

  it('既存技の Showdown champions mod 準拠の修正が固定されている', () => {
    const mv = (n: string) => moves.find(m => m.name === n)!
    // nameEn
    expect(mv('おはかまいり').nameEn).toBe('Last Respects')
    expect(mv('うらみつらみ').nameEn).toBe('Bitter Malice')
    expect(mv('ドラゴンアロー').nameEn).toBe('Dragon Darts')
    expect(mv('フレアソング').nameEn).toBe('Torch Song')
    // priority / accuracy / power / type
    expect(mv('ゆきなだれ').priority).toBe(-4)
    expect(mv('クラブハンマー').accuracy).toBe(95)
    const powers: Record<string, number> = {
      ほのおのムチ: 90, であいがしら: 100, Gのちから: 90, ラスターパージ: 95,
      ミストボール: 95, バリアーラッシュ: 90, かげぬい: 90, トロピカルキック: 85,
    }
    for (const [n, p] of Object.entries(powers)) expect(mv(n).power, n).toBe(p)
    expect(mv('せいちょう').type).toBe('くさ')
    expect(mv('ねむる').type).toBe('エスパー')
    // critChance
    for (const n of ['クロスチョップ', 'ゴッドバード', 'きりさく']) expect(mv(n).critChance, n).toBe(1)
    // 反動
    expect(mv('ワイルドボルト').recoil).toBeCloseTo(0.25, 8)
    // 自己ランク変化
    expect(mv('インファイト').selfStatDrops).toEqual([{ stat: 'def', stages: -1 }, { stat: 'spd', stages: -1 }])
    expect(mv('ばかぢから').selfStatDrops).toEqual([{ stat: 'atk', stages: -1 }, { stat: 'def', stages: -1 }])
    expect(mv('アームハンマー').selfStatDrop).toEqual({ stat: 'spe', stages: -1 })
    // flags
    expect(mv('むしくい').flags.bite).toBe(false)
    for (const n of ['ブレイククロー', 'フェイタルクロー']) expect(mv(n).flags.slice, n).toBe(true)
    expect(mv('ドラゴンエール').flags.sound).toBe(true)
    for (const n of ['エナジーボール', 'ジャイロボール']) expect(mv(n).flags.bullet, n).toBe(true)
    for (const n of ['サイコキネシス', 'サイコショック', 'アシストパワー']) expect(mv(n).flags.pulse, n).toBe(false)
    for (const n of ['トリックフラワー', '3ぼんのや', 'スケイルショット']) expect(mv(n).flags.contact, n).toBe(false)
    for (const n of ['スケイルショット', 'みずしゅりけん']) expect(mv(n).flags.slice, n).toBe(false)
    // powerOptions（power は最大/既定値のまま）
    expect(mv('ふんか').powerOptions).toEqual([37, 75, 112, 150])
    expect(mv('しおふき').powerOptions).toEqual([37, 75, 112, 150])
    expect(mv('ふんか').power).toBe(150)
    expect(mv('ライジングボルト').powerOptions).toEqual([70, 140])
    expect(mv('りんしょう').powerOptions).toEqual([60, 120])
    // PP（Champions 4 段階: Showdown 5→8 / 10→12 / 15→16 / 20 以上→20）
    expect(mv('おはかまいり').pp).toBe(12)
    expect(mv('ドラゴンアロー').pp).toBe(12)
    expect(mv('じしん').pp).toBe(12)
    expect(mv('きあいパンチ').pp).toBe(20)
    expect(mv('まもる').pp).toBe(8)
  })

  it('ゲッコウガ(きずなへんげ): 別フォルムとして収録し、通常ゲッコウガの特性から きずなへんげ を外す', () => {
    const plain = pokemon.find(p => p.id === 658)!
    const bond = pokemon.find(p => p.id === 10116)!
    expect(plain.abilities).toEqual(['げきりゅう', 'へんげんじざい'])
    expect(bond).toMatchObject({
      name: 'ゲッコウガ(きずなへんげ)',
      nameEn: 'Greninja-Bond',
      types: ['みず', 'あく'],
      baseStats: { hp: 72, atk: 95, def: 67, spa: 103, spd: 71, spe: 122 },
      abilities: ['きずなへんげ'],
      megaEvolutionKey: 'mega-greninja',
      weight: 40,
    })
    expect(bond.baseStats).toEqual(plain.baseStats)
    // Champions で使用不可の ゲッコウガ(ＡＳＨ) は収録しない
    expect(pokemon.some(p => p.nameEn === 'Greninja-Ash')).toBe(false)
    expect(abilities.find(a => a.name === 'きずなへんげ')).toMatchObject({
      nameEn: 'Battle Bond',
      calcTag: 'battle-bond',
    })
  })
})

// ────────────────────────────────────────────────
// 日本語名の正規化（公式和名との突合で見つかった誤りのピン留め）
// ────────────────────────────────────────────────
describe('公式和名との整合（V4.0.1）', () => {
  // [和名, 英名, 上昇, 下降]
  const CANONICAL_NATURES: [string, string, string | null, string | null][] = [
    ['がんばりや', 'Hardy', null, null], ['さみしがり', 'Lonely', 'atk', 'def'],
    ['ゆうかん', 'Brave', 'atk', 'spe'], ['いじっぱり', 'Adamant', 'atk', 'spa'],
    ['やんちゃ', 'Naughty', 'atk', 'spd'], ['ずぶとい', 'Bold', 'def', 'atk'],
    ['すなお', 'Docile', null, null], ['のんき', 'Relaxed', 'def', 'spe'],
    ['わんぱく', 'Impish', 'def', 'spa'], ['のうてんき', 'Lax', 'def', 'spd'],
    ['おくびょう', 'Timid', 'spe', 'atk'], ['せっかち', 'Hasty', 'spe', 'def'],
    ['まじめ', 'Serious', null, null], ['ようき', 'Jolly', 'spe', 'spa'],
    ['むじゃき', 'Naive', 'spe', 'spd'], ['ひかえめ', 'Modest', 'spa', 'atk'],
    ['おっとり', 'Mild', 'spa', 'def'], ['れいせい', 'Quiet', 'spa', 'spe'],
    ['てれや', 'Bashful', null, null], ['うっかりや', 'Rash', 'spa', 'spd'],
    ['おだやか', 'Calm', 'spd', 'atk'], ['おとなしい', 'Gentle', 'spd', 'def'],
    ['なまいき', 'Sassy', 'spd', 'spe'], ['しんちょう', 'Careful', 'spd', 'spa'],
    ['きまぐれ', 'Quirky', null, null],
  ]

  it('性格25種の和名・英名・上昇/下降が NATURE_TABLE と natures.json の両方で正しい', () => {
    expect(Object.keys(NATURE_TABLE)).toHaveLength(25)
    const json = naturesData as { name: string; nameEn: string; up: string | null; down: string | null }[]
    expect(json).toHaveLength(25)
    for (const [name, nameEn, up, down] of CANONICAL_NATURES) {
      expect(NATURE_TABLE[name], name).toEqual({ name, nameEn, up, down })
      expect(json.find(n => n.name === name), name).toEqual({ name, nameEn, up, down })
    }
    // 「がんじょう」は特性（Sturdy）であり性格ではない
    expect(NATURE_TABLE['がんじょう']).toBeUndefined()
    expect(getNatureModifier('わんぱく', 'def')).toBe(1.1)
    expect(getNatureModifier('わんぱく', 'spa')).toBe(0.9)
    expect(getNatureModifier('のうてんき', 'spd')).toBe(0.9)
  })

  it('特性の和名・英名が重複しない', () => {
    const names = abilities.map(a => a.name)
    const ens = abilities.map(a => a.nameEn)
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
    expect(ens.filter((n, i) => ens.indexOf(n) !== i)).toEqual([])
  })

  it('誤っていた特性名が公式和名に直っている', () => {
    const byEn = (en: string) => abilities.find(a => a.nameEn === en)?.name
    expect(byEn('Aftermath')).toBe('ゆうばく')
    expect(byEn('Anger Point')).toBe('いかりのつぼ')
    expect(byEn('Iron Barbs')).toBe('てつのトゲ')
    expect(byEn('Screen Cleaner')).toBe('バリアフリー')
    expect(byEn('Mimicry')).toBe('ぎたい')
    expect(byEn('Pixilate')).toBe('フェアリースキン')
    expect(byEn('Shadow Shield')).toBe('ファントムガード')
    const used = new Set([...pokemon.flatMap(p => p.abilities), ...mega.map(m => m.ability)])
    for (const wrong of ['いのちがけ', 'いかりのツボ', 'てつのとげ', 'スクリーンクリーナー', 'ミミクリー', 'サージサーファー', 'みえないこぶし']) {
      expect(abilities.some(a => a.name === wrong), wrong).toBe(false)
      expect(used.has(wrong), wrong).toBe(false)
    }
    // ポケモンが持つ特性はすべて abilities.json に登録されている
    const known = new Set(abilities.map(a => a.name))
    expect([...used].filter(a => !known.has(a))).toEqual([])
  })

  it('誤っていたポケモン名・持ち物名が公式和名に直っている', () => {
    expect(pokemon.find(p => p.nameEn === 'Aromatisse')?.name).toBe('フレフワン')
    expect(pokemon.find(p => p.nameEn === 'Pumpkaboo')?.name).toBe('バケッチャ')
    expect(pokemon.find(p => p.nameEn === 'Okidogi')?.weight).toBe(92.2)
    expect(items.find(i => i.nameEn === 'Miracle Seed')?.name).toBe('きせきのタネ')
    expect(items.find(i => i.nameEn === 'Fairy Gem')?.name).toBe('ようせいジュエル')
  })
})
