import { createNameSearch } from './nameSearch'
import abilitiesData from '@/data/json/abilities.json'
import type { AbilityRecord } from '@/data/schemas/types'

const abilities = abilitiesData as AbilityRecord[]

export const AbilityRepository = {
  getAll(): AbilityRecord[] {
    return abilities
  },

  findByName(name: string): AbilityRecord | undefined {
    return abilities.find(a => a.name === name)
  },

  search: createNameSearch(abilities),
}
