import type { TypeName, StatKey } from '@/domain/models/Pokemon'
import type { SpecialMoveTag, MultiHitData } from '@/domain/models/Move'

export interface PokemonRecord {
  id: number
  name: string
  nameEn: string
  types: TypeName[]
  baseStats: Record<StatKey, number>
  abilities: string[]
  megaEvolutionKey?: string
  weight: number
}

export interface MegaPokemonRecord {
  key: string
  basePokemonId: number
  name: string
  nameEn: string
  types: TypeName[]
  baseStats: Record<StatKey, number>
  ability: string
  weight?: number
}

export interface MoveRecord {
  name: string
  nameEn: string
  type: TypeName
  category: '物理' | '特殊' | '変化'
  power: number | null
  accuracy: number | null
  pp: 8 | 12 | 16 | 20
  priority: number
  flags: {
    contact: boolean
    sound: boolean
    bullet: boolean
    pulse: boolean
    punch: boolean
    bite: boolean
    slice: boolean
    recoil?: boolean
  }
  special: SpecialMoveTag | null
  multiHit?: MultiHitData | null
  /** 可変威力の選択肢（おはかまいり等） */
  powerOptions?: number[]
  /** 使用後の自ステータス低下（りゅうせいぐん=spa-2 等） */
  selfStatDrop?: { stat: StatKey; stages: number }
  /** 使用後の自ステータス変化（複数ステータス: アーマーキャノン=def-1&spd-1 等） */
  selfStatDrops?: { stat: StatKey; stages: number }[]
  /** 確定急所技（常に急所補正で計算） */
  alwaysCrit?: boolean
  /** 相手の防御・特防ランク補正を無視する技（せいなるつるぎ・ＤＤラリアット等） */
  ignoreDefenseStages?: boolean
  /** ちからずくの対象となる追加効果を持つ技 */
  hasSecondaryEffect?: boolean
  /** 急所ランク加算値 (1 = 高急所 1/8, 省略 = 通常 1/24) */
  critChance?: number
  /** 吸収技の回復率（与ダメに対する割合。0.5 = 半分回復、ドレインキッス = 0.75） */
  drain?: number
  /** 反動技の自傷率（実ダメに対する割合。1/3, 1/2, 1/4 など） */
  recoil?: number
}

export interface AbilityRecord {
  name: string
  nameEn: string
  calcTag: string
  description?: string
}

export interface ItemRecord {
  name: string
  nameEn: string
  calcTag: string
  description?: string
  /** 保存済みセッション・登録ビルドの旧表記 */
  aliases?: string[]
  /** 威力補正（4096 基準。タイプ強化 4915、ジュエル 5325） */
  typeBoost?: { type: TypeName; modifier: number }
}

export interface NatureRecord {
  name: string
  nameEn: string
  up: StatKey | null
  down: StatKey | null
}
