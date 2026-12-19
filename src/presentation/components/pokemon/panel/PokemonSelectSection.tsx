import type { PokemonStore } from '@/presentation/store/pokemonStore'
import type { PokemonRecord } from '@/data/schemas/types'
import { PokemonSearch } from '../PokemonSearch'

interface PokemonSelectSectionProps {
  store: PokemonStore
  label: '攻撃側' | '防御側'
  side: 'attacker' | 'defender'
}

/** ポケモン選択（検索 + 種族値表示）。選択時の初期化は store.setPokemon に委ねる */
export function PokemonSelectSection({ store, label, side }: PokemonSelectSectionProps) {
  function handleSelectPokemon(pokemon: PokemonRecord) {
    store.setPokemon(pokemon.id)
  }

  return (
    <div>
      <label className="label block mb-1">ポケモン</label>
      <PokemonSearch
        value={store.pokemonName}
        onSelect={handleSelectPokemon}
        onClear={store.clearPokemonSelection}
        listenFocusShortcut={label === '攻撃側'}
        side={side}
      />
      {store.pokemonId && (
        <div className="flex gap-3 mt-1 text-xs text-fg-muted">
          {([['H', store.baseStats.hp], ['A', store.baseStats.atk], ['B', store.baseStats.def], ['C', store.baseStats.spa], ['D', store.baseStats.spd], ['S', store.baseStats.spe]] as const).map(([label, val]) => (
            <span key={label}><span className="text-fg-subtle mr-0.5">{label}</span>{val}</span>
          ))}
        </div>
      )}
    </div>
  )
}
