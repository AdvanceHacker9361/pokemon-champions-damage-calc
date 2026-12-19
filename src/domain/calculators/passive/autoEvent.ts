import type { SeqEvent } from '@/domain/calculators/BattleSequenceCalc'
import { passiveOriginSuffix } from '@/domain/models/PassiveEffect'
import type { AutoEventItem } from './types'

/** 自動項目を SeqEvent へ変換する */
export function autoItemToSeqEvent(item: AutoEventItem): SeqEvent {
  if (item.kind === 'leechSeed') {
    // side は被ダメ側。防御側が受けるなら攻撃側が植え主（fromAttacker）
    return {
      kind: 'leechSeed',
      direction: item.side === 'defender' ? 'fromAttacker' : 'fromDefender',
      amount: item.amount,
    }
  }
  if (item.kind === 'recover') {
    return item.side === 'attacker'
      ? { kind: 'attackerRecover', amount: item.amount }
      : { kind: 'defenderRecover', amount: item.amount }
  }
  return item.side === 'attacker'
    ? { kind: 'attackerConst', amount: item.amount }
    : { kind: 'defenderConst', amount: item.amount }
}

/** 自動項目の名前（導出効果は「（持ち物）」「（状態異常）」を付ける） */
export function autoItemName(item: AutoEventItem): string {
  return `${item.label}${passiveOriginSuffix(item.origin)}`
}

/** 自動項目の表示ラベル（例: `T2末 すなあらし −9` / `T1攻撃後 いのちのたま（持ち物） 攻−10`） */
export function autoItemLabel(item: AutoEventItem): string {
  const when = item.turn === 0 ? '開始時' : item.timing === 'perAttack' ? `T${item.turn}攻撃後` : `T${item.turn}末`
  const name = autoItemName(item)
  if (item.kind === 'leechSeed') {
    const arrow = item.side === 'defender' ? '攻→防' : '防→攻'
    return `${when} ${name}（${arrow} ${item.amount}）`
  }
  const sign = item.kind === 'recover' ? '+' : '−'
  const who = item.side === 'attacker' ? '攻' : '防'
  return `${when} ${name} ${who}${sign}${item.amount}`
}
