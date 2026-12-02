import type { MoveData } from '@/domain/models/Move'
import type { ComputedStats } from '@/domain/models/Pokemon'

/** ダメージ計算のレベル（Champions はレベル50固定） */
const LEVEL = 50

/**
 * シェルアームズの分類（物理 / 特殊）を解決する。
 *
 * Showdown `shellsidearm.onModifyMove`:
 *   physical = floor(floor(floor(floor(2*L/5+2) * 90 * atk) / def) / 50)
 *   special  = floor(floor(floor(floor(2*L/5+2) * 90 * spa) / spd) / 50)
 *   physical > special なら物理（接触技）。同値はランダムだが、本ツールでは 特殊 を採る。
 *
 * atk/spa/def/spd はランク補正込み・特性/持ち物補正なしの実数値（`getStat(stat, false, true)`）。
 */
export function resolveShellSideArmCategory(
  attackerStats: Pick<ComputedStats, 'atk' | 'spa'>,
  defenderStats: Pick<ComputedStats, 'def' | 'spd'>,
): '物理' | '特殊' {
  const levelFactor = Math.floor(2 * LEVEL / 5 + 2)
  const score = (atk: number, def: number) =>
    Math.floor(Math.floor(Math.floor(levelFactor * 90 * atk) / Math.max(1, def)) / 50)
  const physical = score(attackerStats.atk, defenderStats.def)
  const special = score(attackerStats.spa, defenderStats.spd)
  return physical > special ? '物理' : '特殊'
}

/**
 * シェルアームズなら分類を解決した技を返す（物理化したときは接触技になる）。
 * それ以外の技、または既に物理へ解決済みの技はそのまま返す
 * （1 回の技使用で 1 度だけ判定するため、くだけるよろい等の多段中ランク変動では再判定しない）。
 */
export function resolveShellSideArm(
  move: MoveData,
  attackerStats: Pick<ComputedStats, 'atk' | 'spa'>,
  defenderStats: Pick<ComputedStats, 'def' | 'spd'>,
): MoveData {
  if (move.special !== 'shell-side-arm' || move.category !== '特殊') return move
  if (resolveShellSideArmCategory(attackerStats, defenderStats) !== '物理') return move
  return { ...move, category: '物理', flags: { ...move.flags, contact: true } }
}

/** シェルアームズが物理（接触）技として解決済みか */
export function isShellSideArmPhysical(move: Pick<MoveData, 'special' | 'category'>): boolean {
  return move.special === 'shell-side-arm' && move.category === '物理'
}
