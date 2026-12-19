// アイテムの正本は items.json。Domain には計算に必要なルールだけを出力する。
import { readFileSync, writeFileSync } from 'node:fs'

const items = JSON.parse(readFileSync(new URL('../src/data/json/items.json', import.meta.url), 'utf8'))
const rows = items.filter(item => item.typeBoost).flatMap(({ name, aliases = [], typeBoost }) =>
  [name, ...aliases].map(key =>
    `  [${JSON.stringify(key)}, { type: ${JSON.stringify(typeBoost.type)}, modifier: ${typeBoost.modifier} }],`
  )
)
writeFileSync(new URL('../src/domain/constants/itemTypeBoost.ts', import.meta.url), `// 自動生成。更新は node scripts/generate-item-boosts.mjs
import type { TypeName } from '../models/Pokemon'

export const ITEM_TYPE_BOOSTS: ReadonlyMap<string, { readonly type: TypeName; readonly modifier: number }> = new Map([
${rows.join('\n')}
])

export function getItemTypeBoost(name: string) {
  return ITEM_TYPE_BOOSTS.get(name)
}
`)
