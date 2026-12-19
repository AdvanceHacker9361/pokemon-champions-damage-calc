import { toKatakana } from '@/utils/japanese'

interface NamedRecord {
  name: string
  nameEn: string
}

/** 元の並び順とレコード参照を維持する。かな変換は技・ポケモンだけに適用。 */
export function createNameSearch<T extends NamedRecord>(records: T[], matchKana = false) {
  const index = records.map(record => ({
    record,
    kana: matchKana ? toKatakana(record.name) : undefined,
    en: record.nameEn.toLowerCase(),
  }))

  return (query: string, limit = 20): T[] => {
    const q = query.trim()
    if (!q) return records.slice(0, limit)
    const kana = matchKana ? toKatakana(q) : q
    const en = q.toLowerCase()
    return index
      .filter(row => row.record.name.includes(q) || row.kana?.includes(kana) || row.en.includes(en))
      .slice(0, limit)
      .map(row => row.record)
  }
}
