import { createNameSearch } from './nameSearch'
import pokemonData from '@/data/json/pokemon.json'
import megaData from '@/data/json/pokemon-mega.json'
import type { PokemonRecord, MegaPokemonRecord } from '@/data/schemas/types'

const pokemon = pokemonData as PokemonRecord[]
const megaPokemon = megaData as MegaPokemonRecord[]

const megaByKey = new Map(megaPokemon.map(m => [m.key, m]))
const megaByBaseId = new Map(megaPokemon.map(m => [m.basePokemonId, m]))

// 複数形態（リザードンX/Y等）対応
const megasByBaseId = new Map<number, MegaPokemonRecord[]>()
for (const m of megaPokemon) {
  const list = megasByBaseId.get(m.basePokemonId) ?? []
  list.push(m)
  megasByBaseId.set(m.basePokemonId, list)
}

// 別フォルム種族（ゲッコウガ(きずなへんげ) 等）は megaEvolutionKey で既存メガを共有する。
// メガ側の basePokemonId（ゲッコウガ=658）とは別 id の種族にも同じメガ形態を提供する。
for (const p of pokemon) {
  if (!p.megaEvolutionKey || megasByBaseId.has(p.id)) continue
  const shared = megaByKey.get(p.megaEvolutionKey)
  if (!shared) continue
  megasByBaseId.set(p.id, megasByBaseId.get(shared.basePokemonId) ?? [shared])
  if (!megaByBaseId.has(p.id)) megaByBaseId.set(p.id, shared)
}

export const PokemonRepository = {
  getAll(): PokemonRecord[] {
    return pokemon
  },

  findById(id: number): PokemonRecord | undefined {
    return pokemon.find(p => p.id === id)
  },

  findByName(name: string): PokemonRecord | undefined {
    return pokemon.find(p => p.name === name)
  },

  /** JP/EN 両対応インクリメンタルサーチ（ひらがな↔カタカナ変換対応） */
  search: createNameSearch(pokemon, true),

  getMegaByKey(key: string): MegaPokemonRecord | undefined {
    return megaByKey.get(key)
  },

  getMegaByBaseId(pokemonId: number): MegaPokemonRecord | undefined {
    return megaByBaseId.get(pokemonId)
  },

  /** 複数形態対応: 該当ポケモンの全メガシンカ形態を返す */
  getMegasByBaseId(pokemonId: number): MegaPokemonRecord[] {
    return megasByBaseId.get(pokemonId) ?? []
  },

  getAllMega(): MegaPokemonRecord[] {
    return megaPokemon
  },
}
