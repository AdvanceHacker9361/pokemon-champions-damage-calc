import { emptyMoveInput } from '@/domain/models/MoveInput'
import { create } from 'zustand'
import {
  withStat, getTotalSp, getRemainingsSp,
} from '@/domain/models/StatPoints'
import { SP_MAX_TOTAL } from '@/domain/constants/spLimits'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import type { PokemonStore } from './pokemon/types'
import {
  defaultAbilityActivated, abilityActivatedPatch, flashFireBoostedPatch,
} from './pokemon/abilityActivation'
import { BATTLE_BOND_ABILITY, battleBondTogglePatch } from './pokemon/battleBond'
import {
  megaTogglePatch, megaFormPatch, bladePatch, mightyPatch, typeLossPatch,
} from './pokemon/formTransitions'
import {
  createInitialPokemonState, setPokemonPatch, clearSelectionPatch, resetPatch,
} from './pokemon/resetPatches'

export type { StatNatureVal, PokemonStore, BattleBondApplied } from './pokemon/types'
export {
  defaultAbilityActivated, FLASH_FIRE, abilityActivatedFor, isFlashFireCarried,
} from './pokemon/abilityActivation'
export { BATTLE_BOND_STATS, BATTLE_BOND_ABILITY } from './pokemon/battleBond'

function createPokemonStore() {
  return create<PokemonStore>((set, get) => ({
    ...createInitialPokemonState(),

    setPokemon: (id: number) => {
      const patch = setPokemonPatch(get(), id)
      if (!patch) return
      set(patch)
    },

    clearPokemonSelection: () => set(clearSelectionPatch()),

    setStatNature: (stat, val) => set(s => ({
      statNatures: { ...s.statNatures, [stat]: val },
    })),

    setSp: (stat, value) => {
      const current = get().sp
      const clamped = Math.max(0, Math.min(32, value))
      const newSp = withStat(current, stat, clamped)
      const total = getTotalSp(newSp)
      if (total > SP_MAX_TOTAL) return
      set({ sp: newSp })
    },

    setSpFull: (sp) => {
      const total = getTotalSp(sp)
      if (total > SP_MAX_TOTAL) return
      set({ sp })
    },

    setAbility: (name) => {
      const { isMega, pokemonId } = get()
      if (isMega && pokemonId) {
        const mega = PokemonRepository.getMegaByBaseId(pokemonId)
        if (mega) return
      }
      // きずなへんげ以外へ変更したら発動状態を解除（+1 段階も元に戻す）
      if (name !== BATTLE_BOND_ABILITY && get().battleBondTriggered) {
        get().setBattleBondTriggered(false)
      }
      // 特性を選び直したら条件トグルと同様に もらいび状態も解除する
      set({
        abilityName: name, effectiveAbility: name,
        abilityActivated: defaultAbilityActivated(name), flashFireBoosted: false,
      })
    },

    setItem: (name) => set(s => ({
      itemName: name,
      metronomeMultiplier: name === 'メトロノーム' ? s.metronomeMultiplier : 1,
    })),

    setMega: (enable) => {
      const patch = megaTogglePatch(get(), enable)
      if (patch) set(patch)
    },

    setMegaForm: (key) => {
      const patch = megaFormPatch(get(), key)
      if (patch) set(patch)
    },

    setBlade: (enable) => {
      const patch = bladePatch(get(), enable)
      if (patch) set(patch)
    },

    setMighty: (enable) => {
      const patch = mightyPatch(get(), enable)
      if (patch) set(patch)
    },

    setRank: (stat, rank) => set(s => ({
      ranks: { ...s.ranks, [stat]: Math.max(-6, Math.min(6, rank)) },
    })),

    setStatus: (status) => set({ status }),

    // もらいびの特性条件トグルは「ほのお威力アップ状態」そのもの（flashFireBoosted と同期）
    setAbilityActivated: (v) => set(s => abilityActivatedPatch(s, v)),

    setProteanType: (type) => set({ proteanType: type }),

    setProteanStab: (v) => set({ proteanStab: v }),

    setMove: (slot, moveName) => set(s => {
      const moves: typeof s.moves = [...s.moves]
      moves[slot] = moveName
      // 技を変更したらその枠の威力選択をリセット
      const movePowers: typeof s.movePowers = [...s.movePowers]
      movePowers[slot] = null
      const moveInputs: typeof s.moveInputs = [...s.moveInputs]
      moveInputs[slot] = emptyMoveInput()
      return { moves, movePowers, moveInputs }
    }),

    setMoveInput: (slot, patch) => set(s => {
      const moveInputs: typeof s.moveInputs = [...s.moveInputs]
      moveInputs[slot] = { ...moveInputs[slot], ...patch }
      return { moveInputs }
    }),
    setMovePower: (slot, power) => set(s => {
      const movePowers: typeof s.movePowers = [...s.movePowers]
      movePowers[slot] = power
      return { movePowers }
    }),

    setSupremeOverlordBoost: (v) => set({ supremeOverlordBoost: v }),

    setFocusEnergyActive: (v) => set({ focusEnergyActive: v }),

    setChargeActive: (v) => set({ chargeActive: v }),

    setMetronomeMultiplier: (v) => set({ metronomeMultiplier: Math.min(2, Math.max(1, v)) }),

    setGrounded: (v) => set({ grounded: v }),

    setGlaiveRushVulnerable: (v) => set({ glaiveRushVulnerable: v }),

    setTypeLoss: (key, v) => set(s => typeLossPatch(s, key, v)),

    // ON: A/C/S を +1（+6 は据え置き）し実加算分を記録 / OFF: 記録した分だけ戻す
    setBattleBondTriggered: (v) => set(s => battleBondTogglePatch(s, v)),

    setFlashFireBoosted: (v) => set(s => flashFireBoostedPatch(s, v)),

    reset: () => set(resetPatch()),
  }))
}

export const useAttackerStore = createPokemonStore()
export const useDefenderStore = createPokemonStore()

// SP 残り表示用セレクタ
export function useAttackerSpRemaining() {
  return useAttackerStore(s => getRemainingsSp(s.sp))
}
export function useDefenderSpRemaining() {
  return useDefenderStore(s => getRemainingsSp(s.sp))
}
