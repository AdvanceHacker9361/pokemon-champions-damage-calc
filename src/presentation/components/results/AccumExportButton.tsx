import { useState } from 'react'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useResultStore } from '@/presentation/store/resultStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import type { TypeName } from '@/domain/models/Pokemon'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { passiveOriginSuffix, resolvePassiveAmount, type PassiveEffect } from '@/domain/models/PassiveEffect'
import { useEffectivePassiveEffects } from '@/presentation/hooks/useEffectivePassiveEffects'
import { resolveGlaiveRushDoubling, glaiveRushScaleOf } from '@/domain/calculators/GlaiveRushState'
import {
  useBattleSequence,
  BERRY_ROWS_START_KEY,
  BERRY_ROWS_TRAILING_KEY,
} from '@/presentation/hooks/useBattleSequence'
import { berryItemText } from './berryGhostText'
import { substituteEventText, substituteItemTexts } from './substituteGhostText'

function formatProb(prob: number): string {
  if (prob >= 1.0) return '確定KO'
  if (prob <= 0) return '倒せない'
  return `${(prob * 100).toFixed(1)}%`
}

const TIMING_LABEL = { start: '開始時', turnEnd: 'ターン末', perAttack: '攻撃ごと' } as const

/** 常時効果 1 行分のテキスト（1 適用あたりの実量つき） */
function passiveLine(eff: PassiveEffect, attackerMaxHp: number, defenderMaxHp: number,
                     attackerTypes: TypeName[], defenderTypes: TypeName[]): string {
  const side = eff.side === 'attacker' ? '攻撃側' : '防御側'
  const amount = resolvePassiveAmount(eff.amount, {
    targetMaxHp: eff.side === 'attacker' ? attackerMaxHp : defenderMaxHp,
    targetTypes: eff.side === 'attacker' ? attackerTypes : defenderTypes,
    toxicCounter: 1,
  })
  const sign = eff.kind === 'recover' ? '+' : '-'
  const kindLabel = eff.kind === 'leechSeed' ? '（やどりぎ: 反対側が同量回復）' : ''
  const count = eff.count === 'all' ? '全ターン' : `${eff.count}回`
  const from = eff.startTurn > 1 ? ` T${eff.startTurn}〜` : ''
  const progressive = eff.amount.type === 'toxic' ? '（累進）' : ''
  return `${side} ${eff.label}${passiveOriginSuffix(eff.origin)}: ${sign}${amount}${progressive} / ${TIMING_LABEL[eff.timing]} ${count}${from}${kindLabel}`
}

export function AccumExportButton() {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const events = useProgressionStore(s => s.events)
  const defenderBerry = useProgressionStore(s => s.defenderBerry)
  const attackerBerry = useProgressionStore(s => s.attackerBerry)
  // 手動 + 持ち物・状態異常からの導出効果（導出分は「（持ち物）」等の注記つきで出力）
  const { effective: passiveEffects } = useEffectivePassiveEffects()
  const attackerBaseHp = useAttackerStore(s => s.baseStats.hp)
  const attackerSpHp = useAttackerStore(s => s.sp.hp)
  const attackerTypes = useAttackerStore(s => s.types)
  const attackerGlaiveRush = useAttackerStore(s => s.glaiveRushVulnerable)
  const defenderGlaiveRush = useDefenderStore(s => s.glaiveRushVulnerable)
  const defenderTypes = useDefenderStore(s => s.types)
  const results = useResultStore(s => s.results)
  const defenderBaseHp = useDefenderStore(s => s.baseStats.hp)
  const defenderSpHp = useDefenderStore(s => s.sp.hp)

  const firstAttack = events.find(e => e.kind === 'attack')
  const storeDefHp = defenderBaseHp > 0 ? calculateHP(defenderBaseHp, defenderSpHp) : 0
  const defenderMaxHp =
    results[0]?.result.defenderMaxHp
    ?? (firstAttack && firstAttack.kind === 'attack' ? firstAttack.defenderMaxHp : storeDefHp)
  const attackerMaxHp = attackerBaseHp > 0 ? calculateHP(attackerBaseHp, attackerSpHp) : 0
  const accum = useAccumulatedDamage(defenderMaxHp)
  // きのみ発動行（時系列の行と同じ内容を、発動したイベントの直後に出力）
  const { berryRowsByEventId, substituteRowsByEventId, resolved } = useBattleSequence()
  // きょけんとつげき後の自動補正（フック・時系列UIと同一の純粋関数）
  const glaiveScales = resolveGlaiveRushDoubling(events, {
    initialAttackerVulnerable: attackerGlaiveRush,
    initialDefenderVulnerable: defenderGlaiveRush,
  })

  if (!accum.hasAnything) return null

  function buildText(): string {
    const lines: string[] = []
    lines.push(`総合累積  (HP ${defenderMaxHp})`)
    lines.push('─'.repeat(30))

    const pushBerryLines = (key: string) => {
      for (const item of berryRowsByEventId[key] ?? []) lines.push(`  ${berryItemText(item)}`)
      for (const item of substituteRowsByEventId[key] ?? []) {
        for (const text of substituteItemTexts(item)) lines.push(`  ${text}`)
      }
    }
    pushBerryLines(BERRY_ROWS_START_KEY)

    for (const ev of events) {
      const row = resolved.find(r => r.event.id === ev.id)
      if (row?.ruleText) {
        lines.push([row.label, row.ruleText, row.ruleHint].filter(Boolean).join(' '))
        pushBerryLines(ev.id)
        continue
      }
      switch (ev.kind) {
        case 'attack': {
          const glaive = glaiveRushScaleOf(glaiveScales, ev.id)
          const subMin = Math.round(ev.minDmg * glaive.factor) * ev.usages
          const subMax = Math.round(ev.maxDmg * glaive.factor) * ev.usages
          const usageStr = ev.usages > 1 ? ` ×${ev.usages}` : ''
          const glaiveStr = glaive.doubled ? '(被ダメ2倍)' : ''
          const range = subMin === subMax ? `${subMin}` : `${subMin}〜${subMax}`
          lines.push(`${ev.label}${usageStr}${glaiveStr}: ${range}`)
          break
        }
        case 'painSplit': lines.push('痛み分け（両者HP平均化）'); break
        case 'incoming': lines.push(`攻撃側被ダメ ${ev.moveName ?? '(未選択)'}${ev.crit ? '（急所）' : ''}${glaiveRushScaleOf(glaiveScales, ev.id).doubled ? '(被ダメ2倍)' : ''}`); break
        case 'setupTurn': lines.push(ev.label?.trim() || `${ev.side === 'attacker' ? '攻撃側' : '防御側'}補助技使用`); break
        case 'substitute': {
          const maxHp = ev.side === 'attacker' ? attackerMaxHp : defenderMaxHp
          lines.push(`みがわり（${ev.side === 'attacker' ? '攻撃側' : '防御側'}）: ${substituteEventText(maxHp)}`)
          break
        }
        case 'megaEvolve': lines.push(`${ev.side === 'attacker' ? '攻撃側' : '防御側'}メガシンカ`); break
        case 'defenderConst': lines.push(`${ev.label ?? '防御側ダメ'}: ${ev.amount}`); break
        case 'attackerConst': lines.push(`${ev.label ?? '攻撃側ダメ'}: ${ev.amount}`); break
        case 'defenderRecover': lines.push(`${ev.label ?? '防御側回復'}: -${ev.amount}`); break
        case 'attackerRecover': lines.push(`${ev.label ?? '攻撃側回復'}: -${ev.amount}`); break
        case 'rearmBerry': lines.push(`リサイクル（${ev.side === 'attacker' ? '攻撃側' : '防御側'}きのみ再装填）`); break
        case 'leechSeed': lines.push(`宿り木（${ev.direction === 'fromAttacker' ? '攻→防' : '防→攻'}）`); break
      }
      pushBerryLines(ev.id)
    }
    pushBerryLines(BERRY_ROWS_TRAILING_KEY)

    if (defenderBerry.amount > 0) {
      lines.push(`防御側 オボン/混乱実(HP≤${defenderBerry.thresholdPct}%で1回): -${defenderBerry.amount}`)
    }
    if (attackerBerry.amount > 0) {
      lines.push(`攻撃側 オボン/混乱実(HP≤${attackerBerry.thresholdPct}%で1回): +${attackerBerry.amount}`)
    }

    if (passiveEffects.length > 0) {
      lines.push('常時効果:')
      for (const eff of passiveEffects) {
        lines.push(`  ${passiveLine(eff, attackerMaxHp, defenderMaxHp, attackerTypes, defenderTypes)}`)
      }
    }

    lines.push('─'.repeat(30))
    lines.push(`合計: ${accum.totalMin}〜${accum.totalMax} (${accum.totalMinPct.toFixed(1)}〜${accum.totalMaxPct.toFixed(1)}%)`)
    lines.push('撃破率: ' + formatProb(accum.combinedProb))
    if (resolved.some(r => r.rule?.type === 'ohko')) lines.push('一撃必殺は命中率込み')

    const critAffects = Math.abs(accum.combinedProbWithCrit - accum.combinedProb) > 1e-6
    if (critAffects) {
      lines.push(`急所込み: ${formatProb(accum.combinedProbWithCrit)}`)
    }

    return lines.join('\n')
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildText())
      setCopyStatus('copied')
      setTimeout(() => setCopyStatus('idle'), 2000)
    } catch {
      setCopyStatus('error')
      setTimeout(() => setCopyStatus('idle'), 2000)
    }
  }

  const isError = copyStatus === 'error'

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-live="polite"
      className={`text-xs transition-colors px-1.5 py-0.5 rounded hover:bg-surface-3 ${
        isError ? 'text-danger-2 hover:text-danger-2' : 'text-fg-subtle hover:text-fg'
      }`}
      title={isError ? 'クリップボードへコピーできませんでした' : '総合累積の内訳をテキストでコピー'}
    >
      {copyStatus === 'copied' ? '✓ コピー済み' : isError ? 'コピー失敗' : '累積コピー'}
    </button>
  )
}
