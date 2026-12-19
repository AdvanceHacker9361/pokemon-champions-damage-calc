import { createNameSearch } from './nameSearch'
import itemsData from '@/data/json/items.json'
import type { ItemRecord } from '@/data/schemas/types'

const items = itemsData as ItemRecord[]
const byName = new Map<string, ItemRecord>()
for (const item of items) {
  byName.set(item.name, item)
  for (const alias of item.aliases ?? []) byName.set(alias, item)
}

export const ItemRepository = {
  getAll(): ItemRecord[] {
    return items
  },

  findByName(name: string): ItemRecord | undefined {
    return byName.get(name)
  },

  search: createNameSearch(items),
}
