import { describe, it, expect } from 'vitest'
import {
  executeDamageCalculation,
  prepareMoveForCalculation,
} from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { createSpDistribution } from '@/domain/models/StatPoints'
import type { MoveData } from '@/domain/models/Move'
import type { StatusCondition } from '@/domain/models/Pokemon'

/**
 * Reg.M-D（V4.0.0）: 収録データ（moves.json / pokemon.json）とエンジンの配線を確認する結合テスト。
 * エンジン単体の挙動は tests/domain/RegMDEngine.test.ts、データの値は data-integrity.test.ts が担当する。
 */

const asMove = (name: string): MoveData => {
  const move = MoveRepository.findByName(name)
  if (!move) throw new Error(`moves.json に ${name} がない`)
  return move as unknown as MoveData
}

const stateOf = (
  name: string,
  ability: string,
  extra: Partial<PokemonBattleState> = {},
): PokemonBattleState => {
  const p = PokemonRepository.getAll().find(x => x.name === name)
  if (!p) throw new Error(`pokemon.json に ${name} がない`)
  return {
    baseStats: p.baseStats,
    types: p.types as PokemonBattleState['types'],
    sp: createSpDistribution({}),
    abilityName: ability,
    itemName: null,
    ranks: {},
    status: null,
    ...extra,
  }
}

const field = createDefaultBattleField()
const rolls = (move: MoveData, attacker: PokemonBattleState, defender: PokemonBattleState) =>
  Array.from(executeDamageCalculation({ attacker, defender, move, field }).rolls)

describe('Reg.M-D 結合: 収録データがエンジンの新仕様に配線されている', () => {
  it('フライングプレス: 収録データのタグで かくとう×ひこう の相性になる', () => {
    const move = asMove('フライングプレス')
    expect(move.special).toBe('flying-press')
    const hawlucha = stateOf('ルチャブル', 'じゅうなん')
    // くさ/かくとう（キノガッサ）: かくとう等倍 × ひこう 4倍 = 4倍。同威力の素の かくとう技（等倍）のちょうど 4 倍
    const breloom = stateOf('キノガッサ', 'ほうし')
    const plain: MoveData = { ...move, special: null }
    expect(rolls(move, hawlucha, breloom)).toEqual(rolls(plain, hawlucha, breloom).map(d => d * 4))
    // ゴーストには かくとう 側で無効
    const gengar = stateOf('ゲンガー', 'のろわれボディ')
    expect(rolls(move, hawlucha, gengar).every(d => d === 0)).toBe(true)
  })

  it('シェルアームズ: ガラルヤドラン（A=C）は B の低い相手に物理・接触技として撃つ', () => {
    const move = asMove('シェルアームズ')
    expect(move.special).toBe('shell-side-arm')
    expect(move.category).toBe('特殊')
    const slowbro = stateOf('ガラルヤドラン', 'クイックドロウ')
    // ハピナス（B10 / D135）→ 物理化
    const blissey = stateOf('ハピナス', 'しぜんかいふく')
    const prepared = prepareMoveForCalculation(move, slowbro, blissey)
    expect(prepared.category).toBe('物理')
    expect(prepared.flags.contact).toBe(true)
    // エアームド（B140 / D70）→ 特殊のまま
    const skarmory = stateOf('エアームド', 'がんじょう')
    expect(prepareMoveForCalculation(move, slowbro, skarmory).category).toBe('特殊')
  })

  it('どくぼうそう: ザングースがどく状態だと物理技の威力 2 倍（Champions 仕様）', () => {
    const move = asMove('インファイト')
    const defender = stateOf('ハピナス', 'しぜんかいふく')
    const healthy = stateOf('ザングース', 'どくぼうそう')
    const poisoned = stateOf('ザングース', 'どくぼうそう', { status: 'どく' as StatusCondition })
    const doubled: MoveData = { ...move, power: (move.power ?? 0) * 2 }
    expect(rolls(move, poisoned, defender)).toEqual(rolls(doubled, healthy, defender))
    expect(rolls(move, poisoned, defender)).not.toEqual(rolls(move, healthy, defender))
  })

  it('メガケケンカニ・新規ポケモンがリポジトリから引ける', () => {
    const megas = PokemonRepository.getMegasByBaseId(740)
    expect(megas.map(m => m.name)).toContain('メガケケンカニ')
    for (const name of [
      'アローラライチュウ', 'ガラルヤドラン', 'カクレオン', 'ヒヤッキー', 'ヒスイクレベース',
      'パルデアケンタロス(コンバットしゅ)', 'パルデアケンタロス(ブレイズしゅ)', 'パルデアケンタロス(ウォーターしゅ)',
      'パンプジン(ちいさいサイズ)', 'パンプジン(ふつうのサイズ)', 'パンプジン(おおきいサイズ)', 'パンプジン(とくだいサイズ)',
    ]) {
      expect(PokemonRepository.getAll().some(p => p.name === name), name).toBe(true)
    }
  })
})
