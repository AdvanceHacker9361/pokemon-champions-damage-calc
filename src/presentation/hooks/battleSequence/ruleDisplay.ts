import type { BattleSequenceResult } from '@/domain/calculators/BattleSequenceCalc'
import type { ResolvedEvent } from './types'

/** 各使用の実測値をステップ表へ、複数回の幅を進行行・コピー用へ反映する。 */
export function describeRuleSteps(rows: ResolvedEvent[], ids: string[], result: BattleSequenceResult) {
  const byId = new Map(rows.map(r => [r.event.id, r]))
  result.steps.forEach((step, i) => {
    const row = byId.get(ids[i])
    if (!row) return
    const ev = row.event
    if (ev.kind !== 'attack' && ev.kind !== 'incoming') return
    const rule = row.rule
    const stats = step.ruleDamage
    let text = row.ruleText
    let hint = row.ruleHint
    if (rule?.type === 'fixed') {
      text = String(rule.damage)
      hint = '固定ダメージ'
    } else if (rule?.type === 'ohko') {
      text = '撃破 ' + rule.hitChance * 100 + '%/回'
      hint = '命中率込み。ほかの技は命中時で計算'
    } else if (rule) {
      text = !stats ? '—' : !stats.max ? '失敗' : stats.min === stats.max ? String(stats.min) : stats.min + '〜' + stats.max
      if (rule.type === 'reflect') {
        if (!stats?.max && stats?.failedProb && !row.missingSource && hint?.includes('自動')) {
          hint += '　本体へのダメージなし'
        }
        if (ev.receivedDamage != null) hint = '受けたダメージ ' + ev.receivedDamage + '（手動）'
      } else {
        hint = rule.type === 'user-hp' ? '使用後ひんし' : 'この時点のHPで計算'
        if (stats?.failedProb) hint += '　失敗 ' + Number((stats.failedProb * 100).toFixed(1)) + '%'
      }
    }
    if (!text) return
    step.label += '　' + [text, hint].filter(Boolean).join(' ')
    if (ev.kind === 'attack' && ev.usages > 1 && rule?.type !== 'ohko' && rule?.type !== 'fixed') {
      row.ruleText = row.ruleText ? row.ruleText + ' / ' + text : text
    } else row.ruleText = text
    row.ruleHint = hint
  })
}
