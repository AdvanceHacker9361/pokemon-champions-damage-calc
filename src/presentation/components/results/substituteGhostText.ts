import type { SeqStepSubstituteStats } from '@/domain/calculators/BattleSequenceCalc'

/**
 * みがわり（身代わり）の時系列表示用テキスト（純粋関数）。
 * 確率はエンジンのステップ統計（分布全体に対する質量）をそのまま表示する。
 */

const EPS = 0.0005

/** ゴースト行1項目に必要な最小形（`SubstituteGhostItem` がそのまま満たす） */
export interface SubstituteTextItem {
  side: 'attacker' | 'defender'
  stats: SeqStepSubstituteStats
  bypassReason?: string
}

/** 確率の表示（100% は小数なし） */
export function formatSubstituteProb(p: number): string {
  if (p >= 1 - EPS) return '100%'
  return `${(p * 100).toFixed(1)}%`
}

/** みがわりのコスト（= 身代わりHP）: floor(最大HP / 4) */
export function substituteCost(maxHp: number): number {
  return Math.max(0, Math.floor(maxHp / 4))
}

/** イベント行の静的表示（例: `HP −50（最大HPの1/4）→ 身代わりHP 50`） */
export function substituteEventText(maxHp: number): string {
  const c = substituteCost(maxHp)
  return `HP −${c}（最大HPの1/4）→ 身代わりHP ${c}`
}

function sideLabel(side: 'attacker' | 'defender'): string {
  return side === 'attacker' ? '攻撃側' : '防御側'
}

function hpRangeText(stats: SeqStepSubstituteStats): string | null {
  if (stats.upProb <= EPS || stats.minHp === null || stats.maxHp === null) return null
  return stats.minHp === stats.maxHp ? `残HP ${stats.minHp}` : `残HP ${stats.minHp}〜${stats.maxHp}`
}

/**
 * ゴースト行1項目（1ステップ・片側）のテキスト行。
 * 例: `🛡 みがわり（防御側）: 作成 62.5% · 失敗 37.5%（HP不足）`
 *     `🛡 みがわり（防御側）が受けた ─ 残HP 3〜18 / 破壊 62.5%`
 *     `🛡 みがわり貫通（すじがねいり）`
 */
export function substituteItemTexts(item: SubstituteTextItem): string[] {
  const { stats } = item
  const side = sideLabel(item.side)
  const lines: string[] = []

  if (stats.createdProb > EPS || stats.failedProb > EPS) {
    const parts: string[] = []
    if (stats.createdProb > EPS) parts.push(`作成 ${formatSubstituteProb(stats.createdProb)}`)
    const lowHp = stats.failedProb - stats.failedExistingProb
    if (lowHp > EPS) parts.push(`失敗 ${formatSubstituteProb(lowHp)}（HP不足）`)
    if (stats.failedExistingProb > EPS) {
      parts.push(`失敗 ${formatSubstituteProb(stats.failedExistingProb)}（既に身代わり）`)
    }
    lines.push(`🛡 みがわり（${side}）: ${parts.join(' · ')}`)
  }

  if (stats.hitProb > EPS) {
    const parts: string[] = []
    const range = hpRangeText(stats)
    if (range) parts.push(range)
    if (stats.brokenProb > EPS) parts.push(`破壊 ${formatSubstituteProb(stats.brokenProb)}`)
    lines.push(`🛡 みがわり（${side}）が受けた${parts.length > 0 ? ` ─ ${parts.join(' / ')}` : ''}`)
  }

  if (stats.bypassedProb > EPS) {
    const reason = item.bypassReason ?? '貫通技'
    const prob = stats.bypassedProb < 1 - EPS ? ` ─ 身代わりあり ${formatSubstituteProb(stats.bypassedProb)}` : ''
    lines.push(`🛡 みがわり貫通（${reason}）${prob}`)
  }

  return lines
}

/**
 * ステップ表のバッジ（例: `🛡防 残3〜18` / `🛡防 破壊63%` / `🛡攻 失敗100%`）。
 * そのステップに出来事（作成/失敗・被弾・破壊・貫通）が無ければ null。
 */
export function substituteBadgeText(
  stats: SeqStepSubstituteStats,
  side: 'attacker' | 'defender',
): string | null {
  const active = stats.createdProb > EPS || stats.failedProb > EPS || stats.hitProb > EPS
    || stats.brokenProb > EPS || stats.bypassedProb > EPS
  if (!active) return null
  const short = side === 'attacker' ? '攻' : '防'
  const pct = (p: number) => (p >= 1 - EPS ? '100' : (p * 100).toFixed(0))
  if (stats.brokenProb > EPS) return `🛡${short} 破壊${pct(stats.brokenProb)}%`
  if (stats.upProb > EPS && stats.minHp !== null && stats.maxHp !== null) {
    return stats.minHp === stats.maxHp
      ? `🛡${short} 残${stats.minHp}`
      : `🛡${short} 残${stats.minHp}〜${stats.maxHp}`
  }
  if (stats.failedProb > EPS) return `🛡${short} 失敗${pct(stats.failedProb)}%`
  if (stats.bypassedProb > EPS) return `🛡${short} 貫通`
  return null
}
