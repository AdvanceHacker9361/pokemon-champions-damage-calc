import type { Weather, TerrainField } from '@/domain/models/Pokemon'
import type { PokemonStore } from '../pokemonStore'
import type { BerryConfig, ProgressionEvent } from '../progressionStore'
import type { PassiveEffect } from '@/domain/models/PassiveEffect'

/** ポケモンストアのうちスナップショット対象となるデータフィールドのみ */
export type PokemonSnapshot = Pick<PokemonStore,
  | 'pokemonId' | 'pokemonName' | 'statNatures' | 'sp' | 'abilityName' | 'itemName'
  | 'isMega' | 'canMega' | 'availableMegas' | 'megaKey' | 'isBlade' | 'isMighty'
  | 'ranks' | 'status' | 'abilityActivated' | 'proteanType' | 'proteanStab'
  | 'moveInputs' | 'moves' | 'movePowers' | 'supremeOverlordBoost' | 'focusEnergyActive' | 'chargeActive' | 'metronomeMultiplier'
  | 'grounded' | 'glaiveRushVulnerable' | 'battleBondTriggered' | 'battleBondApplied' | 'flashFireBoosted'
  | 'roostActive' | 'burnedUp' | 'doubleShocked'
  | 'baseStats' | 'types' | 'weight' | 'effectiveAbility'>

/** ポケモンタブ1件（片側の複数構成を保持するための単位） */
export interface PokemonTab {
  id: string
  snapshot: PokemonSnapshot
}

/** 片側のポケモンタブ全体のスナップショット */
export interface PokemonTabsSnapshot {
  tabs: PokemonTab[]
  activeTabId: string | null
}

export interface FieldSnapshot {
  weather: Weather
  terrain: TerrainField
  isReflect: boolean
  isLightScreen: boolean
  isAuroraVeil: boolean
  isTrickRoom: boolean
  isAttackerTailwind?: boolean
  isDefenderTailwind?: boolean
  isGravity: boolean
}

export interface ProgressionSnapshot {
  events: ProgressionEvent[]
  /**
   * 常時効果（V3.18.0）。この機能以前に永続化されたセッションとの後方互換のため optional。
   * 未定義のスナップショットは `migrateProgressionSnapshot` が旧フィールドから生成する。
   */
  passiveEffects?: PassiveEffect[]
  /**
   * @deprecated 旧背景効果（V3.18.0 で常時効果へ移行）。
   * 復元時の移行入力としてのみ読む。新規スナップショットには書き出さない。
   */
  constDmg?: number
  /** @deprecated 旧背景効果。復元時の移行入力としてのみ読む */
  constRec?: number
  /** @deprecated 旧・防御側専用きのみ（V3.18.1 で両側 BerryConfig へ移行）。移行入力としてのみ読む */
  constRecBerry?: number
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  constRecBerryThresholdPct?: number
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  berryCudChew?: boolean
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  berryHarvestChance?: number
  /**
   * きのみ設定（V3.18.1）。この機能以前に永続化されたセッションとの後方互換のため optional。
   * 未定義のスナップショットは `migrateProgressionSnapshot` が旧フィールドから生成する。
   */
  defenderBerry?: BerryConfig
  attackerBerry?: BerryConfig
  /** @deprecated 旧背景効果。復元時の移行入力としてのみ読む */
  poisonTurns?: number
  attackerStartHp: number | null
  defenderStartHp: number | null
}

export interface SessionSnapshot {
  attacker: PokemonSnapshot
  defender: PokemonSnapshot
  field: FieldSnapshot
  progression: ProgressionSnapshot
  /**
   * 攻撃側ポケモンタブ一覧（V3.15）。
   * この機能以前に永続化されたセッションとの後方互換のため optional。
   */
  attackerTabs?: PokemonTabsSnapshot
  /**
   * 防御側ポケモンタブ一覧。
   * 防御側タブ導入以前に永続化されたセッションとの後方互換のため optional。
   */
  defenderTabs?: PokemonTabsSnapshot
}
