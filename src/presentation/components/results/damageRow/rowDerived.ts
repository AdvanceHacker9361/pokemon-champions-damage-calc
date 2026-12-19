import type { MultiHitData, MoveData } from '@/domain/models/Move'

/** 段階威力型（escalating）の威力列。それ以外は null（判別共用体の絞り込み） */
export function escalatingPowers(multiHit: MultiHitData | null | undefined): number[] | null {
  return multiHit?.type === 'escalating' ? multiHit.powers : null
}

/** 威力バッジを出すか（段階威力型は multiHit バッジ側で表示するため重複させない） */
export function shouldShowPowerBadge(
  moveRecord: MoveData | undefined,
  multiHit: MultiHitData | null | undefined,
  resolvedBasePower: number,
): boolean {
  return (
    moveRecord != null &&
    multiHit?.type !== 'escalating' &&
    resolvedBasePower > 0 &&
    (moveRecord.special != null ||
      (moveRecord.powerOptions?.length ?? 0) > 0 ||
      resolvedBasePower !== moveRecord.power)
  )
}

/** 連続技バッジの文言 */
export function multiHitBadgeText(
  multiHit: MultiHitData,
  attackerAbility: string,
  attackerItem: string | null,
): string {
  return multiHit.type === 'fixed' ? `固定${multiHit.count}回`
    : multiHit.type === 'escalating' ? multiHit.powers.join('→')
    : attackerAbility === 'スキルリンク' ? '確定5回'
    : attackerItem === 'いかさまダイス' ? '4〜5回'
    : '2〜5回'
}

/** ばけのかわ発動ラインの文言（未発動時は空文字） */
export function resolveDisguiseLabel(p: {
  isDisguiseIntact: boolean
  isParentalBond: boolean
  multiHit: MultiHitData | null | undefined
  /** 段階威力型の各発個別結果の件数 */
  perHitCount: number | undefined
  variableMultiHitDist: { hits: number; prob: number }[]
}): string {
  const { isDisguiseIntact, isParentalBond, multiHit, perHitCount, variableMultiHitDist } = p
  if (!isDisguiseIntact) return ''
  if (isParentalBond) return 'ばけのかわ発動（親を無効 → 子ダメのみ）'
  if (multiHit?.type === 'escalating' && perHitCount !== undefined && perHitCount > 1)
    return `ばけのかわ発動（1発目無効 → 残${perHitCount - 1}発）`
  if (multiHit?.type === 'fixed' && multiHit.count > 1)
    return `ばけのかわ発動（1発目無効 → 残${multiHit.count - 1}発）`
  if (multiHit?.type === 'variable') {
    const minRemaining = variableMultiHitDist[0].hits - 1
    const maxRemaining = variableMultiHitDist[variableMultiHitDist.length - 1].hits - 1
    const remainingLabel = minRemaining === maxRemaining
      ? `${maxRemaining}発`
      : `${minRemaining}〜${maxRemaining}発加重`
    return `ばけのかわ発動（1発目無効 → 残${remainingLabel}）`
  }
  return 'ばけのかわ発動（全弾無効）'
}

/**
 * 命中率（0〜1）。
 * じゅうりょく: 5/3倍、こうかくレンズ: 1.1倍（最大100%）。必中技（accuracy=null）は影響なし。
 * きょけんとつげき後の防御側へは必中になるため常に 1。
 */
export function resolveHitRate(p: {
  defenderGlaiveRush: boolean
  accuracy: number | null | undefined
  isGravity: boolean
  attackerItem: string | null
}): number {
  const accuracyMult = (p.isGravity ? 5 / 3 : 1) * (p.attackerItem === 'こうかくレンズ' ? 1.1 : 1)
  return p.defenderGlaiveRush
    ? 1.0
    : p.accuracy != null
      ? Math.min(1, p.accuracy / 100 * accuracyMult)
      : 1.0
}

/** 急所率バッジ（確定急所技・通常急所率は null） */
export function resolveCritBadge(
  isAlwaysCrit: boolean,
  critRate: number,
): { cls: string; text: string } | null {
  if (isAlwaysCrit) return null
  return critRate >= 1.0 ? { cls: 'text-danger-1', text: '確定急所' }
    : critRate >= 0.5 ? { cls: 'text-danger-2', text: '急所1/2' }
    : critRate >= 0.12 ? { cls: 'text-danger-3', text: '急所1/8' }
    : null
}

/** 乱数展開の実効ロール見出し */
export function rollsHeading(
  isParentalBond: boolean,
  isDisguiseIntact: boolean,
  multiHit: MultiHitData | null | undefined,
): string {
  return isParentalBond && !isDisguiseIntact ? '合算乱数（親+子）'
    : isDisguiseIntact && isParentalBond ? '子ダメ16乱数'
    : isDisguiseIntact && multiHit?.type === 'variable' ? '最少残弾（1発分）16乱数'
    : isDisguiseIntact ? '実効ダメ16乱数'
    : '16乱数'
}
