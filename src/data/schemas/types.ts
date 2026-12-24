import type { TypeName, StatKey } from '@/domain/models/Pokemon'
import type { MoveData } from '@/domain/models/Move'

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

export type MoveRecord = MoveData

export interface AbilityRecord {
  name: string
  nameEn: string
  calcTag: string
  description?: string
}

export interface ItemRecord {
  flingPower: number | null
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
