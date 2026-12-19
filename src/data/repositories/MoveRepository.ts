import { createNameSearch } from './nameSearch'
import movesData from '@/data/json/moves.json'
import type { MoveRecord } from '@/data/schemas/types'

const moves = movesData as MoveRecord[]

export const MoveRepository = {
  getAll(): MoveRecord[] {
    return moves
  },

  findByName(name: string): MoveRecord | undefined {
    return moves.find(m => m.name === name)
  },

  /** JP/EN 両対応サーチ（ひらがな↔カタカナ変換対応） */
  search: createNameSearch(moves, true),
}
