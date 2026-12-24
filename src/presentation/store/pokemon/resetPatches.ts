import { cloneMoveInputs } from '@/domain/models/MoveInput'
import type { BaseStats, StatKey } from '@/domain/models/Pokemon'
import { createSpDistribution } from '@/domain/models/StatPoints'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import type { StatNatures } from '@/application/usecases/CalculateStatsUseCase'
import { defaultAbilityActivated } from './abilityActivation'
import { NO_BATTLE_BOND_APPLIED } from './battleBond'
import type { PokemonState } from './types'

const DEFAULT_STAT_NATURES: StatNatures = { atk: 1, def: 1, spa: 1, spd: 1, spe: 1 }

const DEFAULT_BASE_STATS: BaseStats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
const DEFAULT_RANKS: Record<StatKey, number> = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }

/**
 * 共通のリセットフィールド。3つのアクション（setPokemon, clearPokemonSelection, reset）で
 * 値が同一のフィールドを集約。条件付き・差分フィールドは各アクションで明示的に上書き。
 */
export const COMMON_RESET_FIELDS = {
  isBlade: false,
  isMighty: false,
  proteanType: null,
  proteanStab: true,
  grounded: false,
  focusEnergyActive: false,
  chargeActive: false,
  glaiveRushVulnerable: false,
  roostActive: false,
  burnedUp: false,
  doubleShocked: false,
  battleBondTriggered: false,
  battleBondApplied: NO_BATTLE_BOND_APPLIED,
  flashFireBoosted: false,
}

/** ストア作成時の初期状態（ストアごとに新しい配列・オブジェクトを生成する） */
export function createInitialPokemonState(): PokemonState {
  return {
    pokemonId: null,
    pokemonName: '',
    statNatures: { ...DEFAULT_STAT_NATURES },
    sp: createSpDistribution(),
    abilityName: 'なし',
    itemName: null,
    isMega: false,
    canMega: false,
    availableMegas: [],
    megaKey: null,
    isBlade: false,
    isMighty: false,
    ranks: { ...DEFAULT_RANKS },
    status: null,
    abilityActivated: false,
    proteanType: null,
    proteanStab: true,
    moveInputs: cloneMoveInputs(),
    moves: [null, null, null, null],
    movePowers: [null, null, null, null],
    supremeOverlordBoost: 0,
    focusEnergyActive: false,
    chargeActive: false,
    metronomeMultiplier: 1,
    grounded: false,
    glaiveRushVulnerable: false,
    roostActive: false,
    burnedUp: false,
    doubleShocked: false,
    battleBondTriggered: false,
    battleBondApplied: NO_BATTLE_BOND_APPLIED,
    flashFireBoosted: false,
    baseStats: { ...DEFAULT_BASE_STATS },
    types: [],
    weight: 0,
    effectiveAbility: 'なし',
  }
}

/** setPokemon の部分更新。null は「種族が見つからない（set を呼ばない）」 */
export function setPokemonPatch(s: PokemonState, id: number): Partial<PokemonState> | null {
  const record = PokemonRepository.findById(id)
  if (!record) return null
  const availableMegas = PokemonRepository.getMegasByBaseId(id)
  const canMega = availableMegas.length > 0
  const isMega = s.isMega && canMega

  let baseStats = record.baseStats
  let types = record.types
  const abilityName = record.abilities[0] ?? 'なし'
  let effectiveAbility = abilityName
  let weight = record.weight
  let megaKey: string | null = null

  if (isMega && availableMegas.length > 0) {
    const mega = availableMegas[0]
    baseStats = mega.baseStats
    types = mega.types
    effectiveAbility = mega.ability
    weight = mega.weight !== undefined ? mega.weight : record.weight
    megaKey = mega.key
  }

  return {
    pokemonId: id,
    pokemonName: record.name,
    baseStats,
    types,
    canMega,
    availableMegas,
    megaKey,
    isMega,
    abilityName: record.abilities[0] ?? 'なし',
    effectiveAbility,
    weight,
    sp: createSpDistribution(),
    ranks: { ...DEFAULT_RANKS },
    status: null,
    abilityActivated: defaultAbilityActivated(effectiveAbility),
    supremeOverlordBoost: 0,
    metronomeMultiplier: s.itemName === 'メトロノーム' ? s.metronomeMultiplier : 1,
    moveInputs: cloneMoveInputs(),
    ...COMMON_RESET_FIELDS,
  }
}

/** clearPokemonSelection の部分更新 */
export function clearSelectionPatch(): Partial<PokemonState> {
  return {
    pokemonId: null,
    pokemonName: '',
    abilityName: 'なし',
    isMega: false,
    canMega: false,
    availableMegas: [],
    megaKey: null,
    abilityActivated: false,
    baseStats: { ...DEFAULT_BASE_STATS },
    types: [],
    weight: 0,
    effectiveAbility: 'なし',
    moveInputs: cloneMoveInputs(),
    ...COMMON_RESET_FIELDS,
  }
}

/** reset の部分更新 */
export function resetPatch(): Partial<PokemonState> {
  return {
    pokemonId: null, pokemonName: '',
    statNatures: { ...DEFAULT_STAT_NATURES },
    sp: createSpDistribution(), abilityName: 'なし', itemName: null,
    isMega: false, canMega: false, availableMegas: [], megaKey: null,
    ranks: { ...DEFAULT_RANKS }, status: null,
    abilityActivated: false,
    moves: [null, null, null, null],
    movePowers: [null, null, null, null],
    supremeOverlordBoost: 0,
    metronomeMultiplier: 1,
    baseStats: { ...DEFAULT_BASE_STATS }, types: [], weight: 0,
    effectiveAbility: 'なし',
    moveInputs: cloneMoveInputs(),
    ...COMMON_RESET_FIELDS,
  }
}
