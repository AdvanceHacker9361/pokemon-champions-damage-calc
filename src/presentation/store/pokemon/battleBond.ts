import type { BattleBondApplied, PokemonState } from './types'

/** きずなへんげで上昇するステータス */
export const BATTLE_BOND_STATS = ['atk', 'spa', 'spe'] as const
export const BATTLE_BOND_ABILITY = 'きずなへんげ'
export const NO_BATTLE_BOND_APPLIED: BattleBondApplied = { atk: 0, spa: 0, spe: 0 }

/**
 * ON: A/C/S を +1（+6 は据え置き）し実加算分を記録 / OFF: 記録した分だけ戻す。
 * 手動でランクを変えた後でも、加算した分だけを引くので ON→OFF は他の変更を壊さない。
 * 状態が変わらないときは空の部分更新を返す
 */
export function battleBondTogglePatch(
  s: Pick<PokemonState, 'battleBondTriggered' | 'battleBondApplied' | 'ranks'>,
  v: boolean
): Partial<PokemonState> {
  if (s.battleBondTriggered === v) return {}
  const ranks = { ...s.ranks }
  const applied: BattleBondApplied = { atk: 0, spa: 0, spe: 0 }
  for (const stat of BATTLE_BOND_STATS) {
    if (v) {
      const next = Math.min(6, ranks[stat] + 1)
      applied[stat] = next - ranks[stat]
      ranks[stat] = next
    } else {
      ranks[stat] = Math.max(-6, ranks[stat] - s.battleBondApplied[stat])
    }
  }
  return {
    battleBondTriggered: v,
    battleBondApplied: v ? applied : NO_BATTLE_BOND_APPLIED,
    ranks,
  }
}
