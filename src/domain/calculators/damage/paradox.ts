import type { ComputedStats, Weather } from '@/domain/models/Pokemon'
import type { BattleField } from '@/domain/models/BattleField'

/** ステータス別補正（わざわい系・こだいかっせい等）の対象となる実数値キー */
export type BoostableStat = 'atk' | 'def' | 'spa' | 'spd'

/**
 * こだいかっせい/クォークチャージで強化されるステータス。
 * ランク補正前の実数値で最も高いもの（同値は こうげき > ぼうぎょ > とくこう > とくぼう > すばやさ の優先）
 */
export function resolveParadoxBoostStat(stats: ComputedStats): BoostableStat | 'spe' {
  const order: (BoostableStat | 'spe')[] = ['atk', 'def', 'spa', 'spd', 'spe']
  let best = order[0]
  for (const k of order) {
    if (stats[k] > stats[best]) best = k
  }
  return best
}

/**
 * こだいかっせい/クォークチャージの発動判定。
 * 手動トグル・ブーストエナジー所持・（こだいかっせい=晴れ / クォークチャージ=エレキフィールド）のいずれかで発動
 */
export function isParadoxAbilityActive(
  ability: string,
  activated: boolean | undefined,
  item: string | null,
  effectiveWeather: Weather | null,
  terrain: BattleField['terrain'],
): boolean {
  if (ability === 'こだいかっせい') {
    return activated === true || item === 'ブーストエナジー' || effectiveWeather === 'はれ'
  }
  if (ability === 'クォークチャージ') {
    return activated === true || item === 'ブーストエナジー' || terrain === 'エレキ'
  }
  return false
}
