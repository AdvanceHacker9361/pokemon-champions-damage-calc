import { PassiveCatalog } from './PassiveCatalog'

export interface PassiveRecoverTabProps {
  defenderMaxHp: number
  attackerMaxHp: number
}

/**
 * 「常時回復」タブ。
 * サブタブ 割合 / 固定値 と対象トグルは `PassiveCatalog` の共通実装。
 */
export function PassiveRecoverTab({ defenderMaxHp, attackerMaxHp }: PassiveRecoverTabProps) {
  return <PassiveCatalog tab="recover" defenderMaxHp={defenderMaxHp} attackerMaxHp={attackerMaxHp} />
}
