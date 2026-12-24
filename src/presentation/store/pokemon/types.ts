import type { MoveInput, MoveInputs } from '@/domain/models/MoveInput'
import type { BaseStats, StatKey, StatusCondition, TypeName } from '@/domain/models/Pokemon'
import type { SpDistribution } from '@/domain/models/StatPoints'
import type { MegaPokemonRecord } from '@/data/schemas/types'
import type { StatNatures } from '@/application/usecases/CalculateStatsUseCase'

/** 性格倍率 3択 */
export type StatNatureVal = 0.9 | 1.0 | 1.1

/** きずなへんげで上昇するステータス（BATTLE_BOND_STATS と対応） */
export type BattleBondApplied = Record<'atk' | 'spa' | 'spe', number>

export interface PokemonState {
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
  moveInputs: MoveInputs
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
}

export interface PokemonActions {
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
  setMoveInput: (slot: 0 | 1 | 2 | 3, patch: Partial<MoveInput>) => void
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

export interface PokemonStore extends PokemonState, PokemonActions {}
