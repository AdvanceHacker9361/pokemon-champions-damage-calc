import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { applyTypeLoss } from '@/domain/calculators/TypeLoss'
import { abilityActivatedFor } from './abilityActivation'
import type { PokemonState } from './types'
import { resolveDerivedFields } from '../resolveDerivedFields'

/** setMega: null は「何もしない（set を呼ばない）」 */
export function megaTogglePatch(s: PokemonState, enable: boolean): Partial<PokemonState> | null {
  const { pokemonId, canMega, abilityName, availableMegas, flashFireBoosted, roostActive } = s
  if (!canMega || !pokemonId) return null

  if (enable) {
    const mega = availableMegas[0]
    if (!mega) return null
    const base = PokemonRepository.findById(pokemonId)
    return {
      isMega: true,
      megaKey: mega.key,
      baseStats: mega.baseStats,
      // フォルムチェンジでタイプは元に戻る（もえつきる・でんこうそうげきの消失を解除）。はねやすめ中は維持
      burnedUp: false,
      doubleShocked: false,
      types: applyTypeLoss(mega.types, { roostActive }),
      effectiveAbility: mega.ability,
      abilityActivated: abilityActivatedFor(mega.ability, flashFireBoosted),
      weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? 0),
    }
  }
  const base = PokemonRepository.findById(pokemonId)
  if (!base) return null
  return {
    isMega: false,
    megaKey: null,
    baseStats: base.baseStats,
    burnedUp: false,
    doubleShocked: false,
    types: applyTypeLoss(base.types, { roostActive }),
    effectiveAbility: abilityName,
    abilityActivated: abilityActivatedFor(abilityName, flashFireBoosted),
    weight: base.weight,
  }
}

/** setMegaForm: null は「何もしない」 */
export function megaFormPatch(s: PokemonState, key: string): Partial<PokemonState> | null {
  const { pokemonId, isMega, availableMegas, flashFireBoosted, roostActive } = s
  if (!pokemonId || !isMega) return null
  const mega = availableMegas.find(m => m.key === key)
  if (!mega) return null
  const base = PokemonRepository.findById(pokemonId)
  return {
    megaKey: mega.key,
    baseStats: mega.baseStats,
    burnedUp: false,
    doubleShocked: false,
    types: applyTypeLoss(mega.types, { roostActive }),
    effectiveAbility: mega.ability,
    abilityActivated: abilityActivatedFor(mega.ability, flashFireBoosted),
    weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? 0),
  }
}

/** setBlade: null は「何もしない」 */
export function bladePatch(s: PokemonState, enable: boolean): Partial<PokemonState> | null {
  const { isBlade, baseStats, effectiveAbility } = s
  if (effectiveAbility !== 'バトルスイッチ') return null
  if (isBlade === enable) return null
  // シールド↔ブレード: atk↔def, spa↔spd を入れ替え
  return {
    isBlade: enable,
    baseStats: {
      ...baseStats,
      atk: baseStats.def,
      def: baseStats.atk,
      spa: baseStats.spd,
      spd: baseStats.spa,
    },
  }
}

/** setMighty: null は「何もしない」 */
export function mightyPatch(s: PokemonState, enable: boolean): Partial<PokemonState> | null {
  const { isMighty, pokemonId, effectiveAbility } = s
  if (effectiveAbility !== 'マイティチェンジ') return null
  if (isMighty === enable) return null
  // ナイーブフォルム ↔ マイティフォルム: HP/Spe は不変、A/B/C/D が変化
  // ナイーブ: 100/70/72/53/62/100
  // マイティ: 100/160/97/106/87/100
  if (enable) {
    return {
      isMighty: true,
      baseStats: { hp: 100, atk: 160, def: 97, spa: 106, spd: 87, spe: 100 },
    }
  }
  // ナイーブフォルムに戻す: 元のレコードから取得
  const record = pokemonId != null ? PokemonRepository.findById(pokemonId) : null
  if (!record) return null
  return {
    isMighty: false,
    baseStats: record.baseStats,
  }
}

/** setTypeLoss の部分更新。変化なしは空の部分更新（購読者通知は set(fn) 側で従来どおり発生） */
export function typeLossPatch(
  s: PokemonState,
  key: 'roostActive' | 'burnedUp' | 'doubleShocked',
  v: boolean
): Partial<PokemonState> {
  if (s[key] === v) return {}
  // 本来のタイプをリポジトリから引き直し、消失フラグを適用し直す
  const derived = resolveDerivedFields({ ...s, [key]: v })
  return { [key]: v, types: derived ? derived.types : s.types }
}
