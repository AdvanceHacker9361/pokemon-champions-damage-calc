import { create } from 'zustand'
import type { StatKey, StatusCondition, TypeName } from '@/domain/models/Pokemon'
import type { SpDistribution } from '@/domain/models/StatPoints'
import {
  createSpDistribution, withStat, getTotalSp, getRemainingsSp,
} from '@/domain/models/StatPoints'
import { SP_MAX_TOTAL } from '@/domain/constants/spLimits'
import type { BaseStats } from '@/domain/models/Pokemon'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { applyTypeLoss } from '@/domain/calculators/TypeLoss'
import { resolveDerivedFields } from './resolveDerivedFields'
import type { StatNatures } from '@/application/usecases/CalculateStatsUseCase'

/** 性格倍率 3択 */
export type StatNatureVal = 0.9 | 1.0 | 1.1

/**
 * 「計算開始時点の状態」で既に発動している条件付き特性。
 * 防御側が HP 満タン前提のため、満タン条件の特性はデフォルト ON、
 * HP 減少が必要な特性は OFF とする。
 */
const INITIALLY_ACTIVATED_ABILITIES = new Set([
  'マルチスケイル',   // HP満タン
  'ファントムガード', // HP満タン
  'ばけのかわ',       // 戦闘開始時は有効
])

export function defaultAbilityActivated(ability: string): boolean {
  return INITIALLY_ACTIVATED_ABILITIES.has(ability)
}

export const FLASH_FIRE = 'もらいび'

/**
 * 特性 `ability` に切り替わった直後の「特性条件」トグル値。
 * もらいびだけは「ほのお威力アップ状態」（flashFireBoosted）を写す — メガシンカの前後で状態を引き継ぐため
 */
export function abilityActivatedFor(ability: string, flashFireBoosted: boolean): boolean {
  return ability === FLASH_FIRE ? flashFireBoosted : defaultAbilityActivated(ability)
}

/**
 * もらいびの引き継ぎ（メガシンカ後で特性がもらいびでない）として計算に渡すべきか。
 * 特性がもらいびの間は従来の「特性条件」トグル（abilityActivated）経路で ×1.5 が乗るため false
 */
export function isFlashFireCarried(s: {
  flashFireBoosted?: boolean; abilityName: string; effectiveAbility: string
}): boolean {
  return s.flashFireBoosted === true && s.abilityName === FLASH_FIRE && s.effectiveAbility !== FLASH_FIRE
}

const NATURE_STATS: Exclude<StatKey, 'hp'>[] = ['atk', 'def', 'spa', 'spd', 'spe']
const DEFAULT_STAT_NATURES: StatNatures = Object.fromEntries(
  NATURE_STATS.map(s => [s, 1.0])
) as StatNatures

export interface PokemonStore {
  // State
  pokemonId: number | null
  pokemonName: string
  statNatures: StatNatures
  sp: SpDistribution
  abilityName: string
  itemName: string | null
  isMega: boolean
  canMega: boolean
  availableMegas: MegaPokemonRecord[]  // 利用可能なメガ形態リスト（複数形態対応）
  megaKey: string | null               // 選択中のメガ形態キー
  isBlade: boolean  // バトルスイッチ: true=ブレードフォルム, false=シールドフォルム
  isMighty: boolean // マイティチェンジ: true=マイティフォルム, false=ナイーブフォルム
  ranks: Record<StatKey, number>
  status: StatusCondition
  abilityActivated: boolean
  proteanType: TypeName | null
  /** へんげんじざい発動中のタイプ一致補正（true=1.5倍, false=なし） */
  proteanStab: boolean
  moves: [string | null, string | null, string | null, string | null]
  /** 可変威力技のスロットごとの選択威力（null = 技デフォルト値を使用） */
  movePowers: [number | null, number | null, number | null, number | null]
  /** そうだいしょう: 倒れた味方の数 0/1/2 */
  supremeOverlordBoost: 0 | 1 | 2
  /** きあいだめ状態（急所ランク+2） */
  focusEnergyActive: boolean
  /** じゅうでん状態（次の電気技の威力2倍） */
  chargeActive: boolean
  /** メトロノーム: 同じ技の連続使用による威力倍率 */
  metronomeMultiplier: number
  /** 接地状態（うちおとす等）: じめん技が ひこう/ふゆう にも当たる */
  grounded: boolean
  /**
   * きょけんとつげき使用後の状態（セグレイブ）。
   * 次に自分が動くまで、受けるダメージが2倍になり相手の攻撃は必中になる。
   */
  glaiveRushVulnerable: boolean
  /** はねやすめ使用中: そのターンの終わりまで ひこう タイプを失う（接地扱い） */
  roostActive: boolean
  /** もえつきる使用後: 交代するまで ほのお タイプを失う（メガシンカで元に戻る） */
  burnedUp: boolean
  /** でんこうそうげき使用後: 交代するまで でんき タイプを失う（メガシンカで元に戻る） */
  doubleShocked: boolean
  /**
   * きずなへんげ発動後の状態（相手を技で倒した後、A・C・S が 1 段階上昇。1 試合に 1 回）。
   * ON/OFF は ranks の atk/spa/spe を ±1 する（battleBondApplied に実際に加算した分を記録）
   */
  battleBondTriggered: boolean
  /** ON 時に実際に加算した段階（+6 で頭打ちなら 0）。OFF で厳密に元へ戻すために保持 */
  battleBondApplied: BattleBondApplied
  /**
   * もらいびの「ほのお威力アップ状態」（2026/12/2 調整でメガシンカ後も継続）。
   * 唯一の状態源。特性がもらいびの間は abilityActivated と常に一致し、
   * メガシンカでもらいび以外の特性になっても保持される
   */
  flashFireBoosted: boolean
  // Derived (cached)
  baseStats: BaseStats
  types: TypeName[]
  weight: number
  effectiveAbility: string

  // Actions
  setPokemon: (id: number) => void
  clearPokemonSelection: () => void
  setStatNature: (stat: StatKey, val: number) => void
  setSp: (stat: StatKey, value: number) => void
  setSpFull: (sp: SpDistribution) => void
  setAbility: (name: string) => void
  setItem: (name: string | null) => void
  setMega: (enable: boolean) => void
  setMegaForm: (key: string) => void   // X/Y等の形態切り替え
  setBlade: (enable: boolean) => void
  setMighty: (enable: boolean) => void
  setRank: (stat: StatKey, rank: number) => void
  setStatus: (status: StatusCondition) => void
  setAbilityActivated: (v: boolean) => void
  setProteanType: (type: TypeName | null) => void
  setProteanStab: (v: boolean) => void
  setMove: (slot: 0 | 1 | 2 | 3, moveName: string | null) => void
  setMovePower: (slot: 0 | 1 | 2 | 3, power: number | null) => void
  setSupremeOverlordBoost: (v: 0 | 1 | 2) => void
  setFocusEnergyActive: (v: boolean) => void
  setChargeActive: (v: boolean) => void
  setMetronomeMultiplier: (v: number) => void
  setGrounded: (v: boolean) => void
  setGlaiveRushVulnerable: (v: boolean) => void
  /** はねやすめ / もえつきる / でんこうそうげき によるタイプ消失の切替（types を再計算する） */
  setTypeLoss: (key: 'roostActive' | 'burnedUp' | 'doubleShocked', v: boolean) => void
  setBattleBondTriggered: (v: boolean) => void
  setFlashFireBoosted: (v: boolean) => void
  reset: () => void
}

/** きずなへんげで上昇するステータス */
export const BATTLE_BOND_STATS = ['atk', 'spa', 'spe'] as const
export type BattleBondApplied = Record<(typeof BATTLE_BOND_STATS)[number], number>
export const BATTLE_BOND_ABILITY = 'きずなへんげ'
const NO_BATTLE_BOND_APPLIED: BattleBondApplied = { atk: 0, spa: 0, spe: 0 }

const DEFAULT_BASE_STATS: BaseStats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
const DEFAULT_RANKS: Record<StatKey, number> = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }

/**
 * 共通のリセットフィールド。3つのアクション（setPokemon, clearPokemonSelection, reset）で
 * 値が同一のフィールドを集約。条件付き・差分フィールドは各アクションで明示的に上書き。
 */
const COMMON_RESET_FIELDS = {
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

function createPokemonStore() {
  return create<PokemonStore>((set, get) => ({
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

    setPokemon: (id: number) => {
      const record = PokemonRepository.findById(id)
      if (!record) return
      const availableMegas = PokemonRepository.getMegasByBaseId(id)
      const canMega = availableMegas.length > 0
      const isMega = get().isMega && canMega

      let baseStats = record.baseStats as BaseStats
      let types = record.types as TypeName[]
      const abilityName = record.abilities[0] ?? 'なし'
      let effectiveAbility = abilityName
      let weight = record.weight
      let megaKey: string | null = null

      if (isMega && availableMegas.length > 0) {
        const mega = availableMegas[0]
        baseStats = mega.baseStats as BaseStats
        types = mega.types as TypeName[]
        effectiveAbility = mega.ability
        weight = mega.weight !== undefined ? mega.weight : record.weight
        megaKey = mega.key
      }

      set({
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
        metronomeMultiplier: get().itemName === 'メトロノーム' ? get().metronomeMultiplier : 1,
        ...COMMON_RESET_FIELDS,
      })
    },

    clearPokemonSelection: () => set({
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
      ...COMMON_RESET_FIELDS,
    }),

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
      const { pokemonId, canMega, abilityName, availableMegas, flashFireBoosted, roostActive } = get()
      if (!canMega || !pokemonId) return

      if (enable) {
        const mega = availableMegas[0]
        if (!mega) return
        const base = PokemonRepository.findById(pokemonId)
        set({
          isMega: true,
          megaKey: mega.key,
          baseStats: mega.baseStats as BaseStats,
          // フォルムチェンジでタイプは元に戻る（もえつきる・でんこうそうげきの消失を解除）。はねやすめ中は維持
          burnedUp: false,
          doubleShocked: false,
          types: applyTypeLoss(mega.types as TypeName[], { roostActive }),
          effectiveAbility: mega.ability,
          abilityActivated: abilityActivatedFor(mega.ability, flashFireBoosted),
          weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? 0),
        })
      } else {
        const base = PokemonRepository.findById(pokemonId)
        if (!base) return
        set({
          isMega: false,
          megaKey: null,
          baseStats: base.baseStats as BaseStats,
          burnedUp: false,
          doubleShocked: false,
          types: applyTypeLoss(base.types as TypeName[], { roostActive }),
          effectiveAbility: abilityName,
          abilityActivated: abilityActivatedFor(abilityName, flashFireBoosted),
          weight: base.weight,
        })
      }
    },

    setMegaForm: (key) => {
      const { pokemonId, isMega, availableMegas, flashFireBoosted, roostActive } = get()
      if (!pokemonId || !isMega) return
      const mega = availableMegas.find(m => m.key === key)
      if (!mega) return
      const base = PokemonRepository.findById(pokemonId)
      set({
        megaKey: mega.key,
        baseStats: mega.baseStats as BaseStats,
        burnedUp: false,
        doubleShocked: false,
        types: applyTypeLoss(mega.types as TypeName[], { roostActive }),
        effectiveAbility: mega.ability,
        abilityActivated: abilityActivatedFor(mega.ability, flashFireBoosted),
        weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? 0),
      })
    },

    setBlade: (enable) => {
      const { isBlade, baseStats, effectiveAbility } = get()
      if (effectiveAbility !== 'バトルスイッチ') return
      if (isBlade === enable) return
      // シールド↔ブレード: atk↔def, spa↔spd を入れ替え
      set({
        isBlade: enable,
        baseStats: {
          ...baseStats,
          atk: baseStats.def,
          def: baseStats.atk,
          spa: baseStats.spd,
          spd: baseStats.spa,
        },
      })
    },

    setMighty: (enable) => {
      const { isMighty, pokemonId, effectiveAbility } = get()
      if (effectiveAbility !== 'マイティチェンジ') return
      if (isMighty === enable) return
      // ナイーブフォルム ↔ マイティフォルム: HP/Spe は不変、A/B/C/D が変化
      // ナイーブ: 100/70/72/53/62/100
      // マイティ: 100/160/97/106/87/100
      if (enable) {
        set({
          isMighty: true,
          baseStats: { hp: 100, atk: 160, def: 97, spa: 106, spd: 87, spe: 100 },
        })
      } else {
        // ナイーブフォルムに戻す: 元のレコードから取得
        const record = pokemonId != null ? PokemonRepository.findById(pokemonId) : null
        if (!record) return
        set({
          isMighty: false,
          baseStats: record.baseStats as BaseStats,
        })
      }
    },

    setRank: (stat, rank) => set(s => ({
      ranks: { ...s.ranks, [stat]: Math.max(-6, Math.min(6, rank)) },
    })),

    setStatus: (status) => set({ status }),

    // もらいびの特性条件トグルは「ほのお威力アップ状態」そのもの（flashFireBoosted と同期）
    setAbilityActivated: (v) => set(s => (
      s.effectiveAbility === FLASH_FIRE
        ? { abilityActivated: v, flashFireBoosted: v }
        : { abilityActivated: v }
    )),

    setProteanType: (type) => set({ proteanType: type }),

    setProteanStab: (v) => set({ proteanStab: v }),

    setMove: (slot, moveName) => set(s => {
      const moves = [...s.moves] as typeof s.moves
      moves[slot] = moveName
      // 技を変更したらその枠の威力選択をリセット
      const movePowers = [...s.movePowers] as typeof s.movePowers
      movePowers[slot] = null
      return { moves, movePowers }
    }),

    setMovePower: (slot, power) => set(s => {
      const movePowers = [...s.movePowers] as typeof s.movePowers
      movePowers[slot] = power
      return { movePowers }
    }),

    setSupremeOverlordBoost: (v) => set({ supremeOverlordBoost: v }),

    setFocusEnergyActive: (v) => set({ focusEnergyActive: v }),

    setChargeActive: (v) => set({ chargeActive: v }),

    setMetronomeMultiplier: (v) => set({ metronomeMultiplier: Math.min(2, Math.max(1, v)) }),

    setGrounded: (v) => set({ grounded: v }),

    setGlaiveRushVulnerable: (v) => set({ glaiveRushVulnerable: v }),

    setTypeLoss: (key, v) => set(s => {
      if (s[key] === v) return {}
      // 本来のタイプをリポジトリから引き直し、消失フラグを適用し直す
      const derived = resolveDerivedFields({ ...s, [key]: v })
      return { [key]: v, types: derived ? derived.types : s.types }
    }),

    // ON: A/C/S を +1（+6 は据え置き）し実加算分を記録 / OFF: 記録した分だけ戻す。
    // 手動でランクを変えた後でも、加算した分だけを引くので ON→OFF は他の変更を壊さない
    setBattleBondTriggered: (v) => set(s => {
      if (s.battleBondTriggered === v) return {}
      const ranks = { ...s.ranks }
      const applied: BattleBondApplied = { atk: 0, spa: 0, spe: 0 }
      for (const stat of BATTLE_BOND_STATS) {
        if (v) {
          const next = Math.min(6, ranks[stat] + 1)
          applied[stat] = next - ranks[stat]
          ranks[stat] = next
        } else {
          ranks[stat] = Math.max(-6, ranks[stat] - s.battleBondApplied[stat])
        }
      }
      return {
        battleBondTriggered: v,
        battleBondApplied: v ? applied : NO_BATTLE_BOND_APPLIED,
        ranks,
      }
    }),

    setFlashFireBoosted: (v) => set(s => (
      s.effectiveAbility === FLASH_FIRE
        ? { flashFireBoosted: v, abilityActivated: v }
        : { flashFireBoosted: v }
    )),

    reset: () => set({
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
      ...COMMON_RESET_FIELDS,
    }),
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
