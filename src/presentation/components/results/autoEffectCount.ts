import type { AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import type { BerryGhostItem, SubstituteGhostItem } from '@/presentation/hooks/useBattleSequence'
import { substituteItemTexts } from './substituteGhostText'

/** この3ソースから描画される項目数（0 ならゴースト行は null）。自動行の件数表示にも使う */
export function countAutoEffectItems(
  passiveItems: AutoEventItem[],
  berryItems: BerryGhostItem[],
  substituteItems: SubstituteGhostItem[],
): number {
  const substituteLines = substituteItems.reduce((n, item) => n + substituteItemTexts(item).length, 0)
  return passiveItems.length + berryItems.length + substituteLines
}
