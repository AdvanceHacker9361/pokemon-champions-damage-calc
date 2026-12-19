import { describe, expect, it } from 'vitest'
import { decodeFromUrl, encodeToUrl } from '@/application/usecases/ShareStateUseCase'
import { createSpDistribution } from '@/domain/models/StatPoints'
import { AbilityRepository } from '@/data/repositories/AbilityRepository'
import { ItemRepository } from '@/data/repositories/ItemRepository'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { APP_VERSION } from '@/infrastructure/version'

describe('リポジトリの検索互換性', () => {
  it('空白・英語の大小文字・上限・元データの順序と参照を維持する', () => {
    for (const repo of [AbilityRepository, ItemRepository, MoveRepository, PokemonRepository]) {
      const records = repo.getAll()
      expect(repo.search('  ', 2)).toEqual(records.slice(0, 2))
      const expected = records.filter(r => r.nameEn.toLowerCase().includes('a')).slice(0, 3)
      const actual = repo.search(' A ', 3)
      expect(actual).toHaveLength(expected.length)
      expected.forEach((record, index) => expect(actual[index]).toBe(record))
    }
  })

  it('技とポケモンだけかな変換を適用する', () => {
    expect(PokemonRepository.search('がぶりあす')).toContain(PokemonRepository.findByName('ガブリアス'))
    expect(MoveRepository.search('じしん')).toContain(MoveRepository.findByName('じしん'))
    expect(MoveRepository.search('ジシン')).toContain(MoveRepository.findByName('じしん'))
    expect(ItemRepository.search('しるく')).toEqual([])
    expect(ItemRepository.findByName('きせきのたね')).toBe(ItemRepository.findByName('きせきのタネ'))
  })
})

it('共有URLはビルド時の版と攻守の旧パラメータを維持する', () => {
  const pokemon = {
    pokemonId: 25, natureName: 'まじめ', sp: createSpDistribution({ atk: 32 }),
    abilityName: 'せいでんき', itemName: 'でんきだま', isMega: false,
    moves: [null, 'じしん', null, null], ranks: {}, status: null,
  }
  const state = {
    version: 'old', attacker: pokemon, defender: { ...pokemon, pokemonId: 26 },
    weather: 'はれ', terrain: null, isReflect: true, isLightScreen: false,
    isAuroraVeil: false, isTrickRoom: true,
  }
  const url = encodeToUrl(state)
  const params = new URLSearchParams(url)
  expect(params.get('am1')).toBe('じしん')
  expect(params.get('did')).toBe('26')
  expect(decodeFromUrl(url)).toEqual({ ...state, version: APP_VERSION })
})
