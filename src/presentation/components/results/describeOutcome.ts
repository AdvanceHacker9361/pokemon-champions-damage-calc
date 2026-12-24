import type { DamageResult } from '@/domain/models/DamageResult'
import type { MoveOutcome } from '@/domain/calculators/FixedDamage'
import { koLabelText } from '@/presentation/utils/koColor'

export function describeOutcome(result: DamageResult, outcome: MoveOutcome | undefined = result.outcome) {
  const rule = result.damageRule
  const note = outcome && 'manual' in outcome && outcome.manual ? '　加算後は進行中のHPで計算' : ''
  switch (outcome?.kind) {
    case 'noEffect': return { title: '効果がない', hint: outcome.reason }
    case 'failed': return { title: '失敗', hint: outcome.reason + note }
    case 'needsInput': return { title: '入力待ち', hint: outcome.message }
    case 'ohko': return {
      title: '命中時 確定1発',
      hint: '撃破率 ' + outcome.hitChance * 100 + '%（命中率込み）' + (outcome.hitChance === 0.2 ? ' こおりタイプ以外が使用' : ''),
    }
    case 'rule': {
      const { userHp, targetHp } = outcome
      const hint = rule?.type === 'fixed' ? '固定ダメージ'
        : rule?.type === 'half-target-hp' ? '相手HP ' + targetHp + ' の半分'
        : rule?.type === 'hp-gap' ? '相手HP ' + targetHp + ' − 自分HP ' + userHp
        : rule?.type === 'reflect' ? '受けたダメージ ' + result.receivedDamage + ' ×' + rule.num / rule.den
        : '自分HP ' + userHp + '（使用後ひんし）'
      const title = rule?.type === 'fixed' ? koLabelText(result.koResult)
        : result.max >= targetHp ? '確定1発' : '1発では倒せない'
      return { title, hint: hint + note, value: result.max + ' (' + result.percentMax.toFixed(1) + '%)' }
    }
  }
}
