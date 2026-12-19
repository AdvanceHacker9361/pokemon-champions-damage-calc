import type { AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'

/**
 * 自動展開項目から resolved 行用の合成 ProgressionEvent を種別ごとに構築する
 * （`autoItemToSeqEvent` と同じ種別対応。型キャストなし）。
 * id は `auto:` プレフィックス。
 */
export function buildAutoProgressionEvent(item: AutoEventItem, seq: number, index: number): ProgressionEvent {
  const id = `auto:${item.effectId}:${item.turn}:${seq}-${index}`
  if (item.kind === 'leechSeed') {
    // side は被ダメ側。防御側が受けるなら攻撃側が植え主（fromAttacker）
    return {
      kind: 'leechSeed', id,
      direction: item.side === 'defender' ? 'fromAttacker' : 'fromDefender',
      amount: item.amount,
    }
  }
  if (item.kind === 'recover') {
    return item.side === 'attacker'
      ? { kind: 'attackerRecover', id, amount: item.amount }
      : { kind: 'defenderRecover', id, amount: item.amount }
  }
  return item.side === 'attacker'
    ? { kind: 'attackerConst', id, amount: item.amount }
    : { kind: 'defenderConst', id, amount: item.amount }
}
