import { applyTypeLoss, TYPE_LOSS_MOVES } from '@/domain/calculators/TypeLoss'
import { abilityActivatedFor, isFlashFireCarried, type PokemonStore } from '@/presentation/store/pokemonStore'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'

export function toBattleState(s: PokemonStore): PokemonBattleState {
  return {
    baseStats: s.baseStats,
    types: s.types,
    sp: s.sp,
    statNatures: s.statNatures,
    abilityName: s.effectiveAbility,
    itemName: s.itemName,
    speciesName: s.pokemonName,
    ranks: s.ranks,
    status: s.status,
    abilityActivated: s.abilityActivated,
    supremeOverlordBoost: s.supremeOverlordBoost,
    proteanType: s.proteanType,
    proteanStab: s.proteanStab,
    weight: s.weight,
    chargeActive: s.chargeActive,
    flashFireBoosted: isFlashFireCarried(s),
    metronomeMultiplier: s.metronomeMultiplier,
    grounded: s.grounded,
    // glaiveRushVulnerable は載せない: 手動トグルは時系列の位置で有効期間が決まるため
    // `resolveGlaiveRushDoubling` の初期値として扱い、被ダメ計算時に明示的に渡す
  }
}

/** もえつきる・でんこうそうげき の使用後、使用者から該当タイプを取り除いた状態を返す */
export function afterTypeLossMove(state: PokemonBattleState, moveName: string | undefined): PokemonBattleState {
  const key = moveName ? TYPE_LOSS_MOVES[moveName] : undefined
  if (!key) return state
  const types = applyTypeLoss(state.types, { [key]: true })
  return types === state.types ? state : { ...state, types }
}

export function toBaseBattleState(s: PokemonStore): PokemonBattleState {
  const base = s.pokemonId != null ? PokemonRepository.findById(s.pokemonId) : undefined
  if (!base) return toBattleState(s)
  return {
    ...toBattleState(s),
    baseStats: base.baseStats,
    // パネルのタイプ消失トグルは時系列の初期状態として扱う
    types: applyTypeLoss(base.types, s),
    abilityName: s.abilityName,
    weight: base.weight,
    // もらいびの「ほのお威力アップ状態」は時系列全体の初期状態: メガシンカ前は特性もらいび＋条件ON の従来経路
    abilityActivated: abilityActivatedFor(s.abilityName, s.flashFireBoosted),
    flashFireBoosted: false,
  }
}

export function toMegaBattleState(s: PokemonStore, megaKey: string): PokemonBattleState {
  const mega = PokemonRepository.getMegaByKey(megaKey)
  const base = s.pokemonId != null ? PokemonRepository.findById(s.pokemonId) : undefined
  if (!mega) return toBattleState(s)
  return {
    ...toBattleState(s),
    baseStats: mega.baseStats,
    // メガシンカ（フォルムチェンジ）で もえつきる・でんこうそうげき のタイプ消失は元に戻る
    types: applyTypeLoss(mega.types, { roostActive: s.roostActive }),
    abilityName: mega.ability,
    weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? s.weight),
    abilityActivated: abilityActivatedFor(mega.ability, s.flashFireBoosted),
    // メガシンカ後も もらいびの状態を引き継ぐ（2026/12/2 調整）
    flashFireBoosted: isFlashFireCarried({
      flashFireBoosted: s.flashFireBoosted, abilityName: s.abilityName, effectiveAbility: mega.ability,
    }),
  }
}
