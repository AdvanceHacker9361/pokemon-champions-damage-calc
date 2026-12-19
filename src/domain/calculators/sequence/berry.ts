import type { BerryOption, SeqStepBerryStats } from './types'

/**
 * 片側のきのみ状態機械。状態は consumed(0/1) と cud(0/1/2, はんすう用カウントダウン) の packing。
 * unit = きのみなし:1 / はんすうなし:2 / はんすうあり:6
 */
interface BerryRuntime {
  active: boolean
  threshold: number
  amount: number
  cudEnabled: boolean
  harvestChance: number
  unit: number
  pack: (consumed: number, cud: number) => number
  consumedOf: (state: number) => number
  cudOf: (state: number) => number
}

export function makeBerryRuntime(opt: BerryOption | undefined): BerryRuntime {
  if (opt == null || opt.amount <= 0) {
    return {
      active: false, threshold: 0, amount: 0, cudEnabled: false, harvestChance: 0, unit: 1,
      pack: () => 0, consumedOf: () => 0, cudOf: () => 0,
    }
  }
  const cudEnabled = opt.cudChew === true
  return {
    active: true,
    threshold: opt.threshold,
    amount: opt.amount,
    cudEnabled,
    harvestChance: Math.max(0, Math.min(1, opt.harvestChance ?? 0)),
    unit: cudEnabled ? 6 : 2,
    pack: (consumed, cud) => (cudEnabled ? consumed * 3 + cud : consumed),
    consumedOf: state => (cudEnabled ? Math.floor(state / 3) : state),
    cudOf: state => (cudEnabled ? state % 3 : 0),
  }
}

/** ターン境界のしゅうかく分岐（消費済みなら harvestChance で再装填） */
function harvestBranches(
  berry: BerryRuntime, consumed: number, cud: number,
): { state: number; prob: number }[] {
  if (berry.harvestChance > 0 && consumed === 1) {
    const branches = [{ state: berry.pack(0, cud), prob: berry.harvestChance }]
    if (berry.harvestChance < 1) {
      branches.push({ state: berry.pack(1, cud), prob: 1 - berry.harvestChance })
    }
    return branches
  }
  return [{ state: berry.pack(consumed, cud), prob: 1 }]
}

/** HP減少時・初期状態の発動とはんすう予約を両側共通で処理する。 */
export function triggerBerry(
  berry: BerryRuntime, stats: SeqStepBerryStats, maxHp: number, hp: number, state: number, mass: number,
) {
  if (berry.active && berry.consumedOf(state) === 0 && hp > 0 && hp <= berry.threshold) {
    const healed = Math.min(maxHp, hp + berry.amount)
    stats.triggerProb += mass
    stats.healExpected += mass * (healed - hp)
    return { hp: healed, state: berry.pack(1, berry.cudEnabled ? 2 : 0) }
  }
  return { hp, state }
}

/** ターン末のはんすう処理後にしゅうかく分岐を決める。 */
export function advanceBerry(
  berry: BerryRuntime, stats: SeqStepBerryStats, maxHp: number, hp: number, state: number, mass: number,
) {
  let cud = berry.cudOf(state)
  if (berry.cudEnabled && cud === 1) {
    const healed = Math.min(maxHp, hp + berry.amount)
    stats.triggerProb += mass
    stats.cudProb += mass
    stats.healExpected += mass * (healed - hp)
    hp = healed
    cud = 0
  } else if (berry.cudEnabled && cud === 2) {
    cud = 1
  }

  const consumed = berry.consumedOf(state)
  if (berry.active && consumed === 1) stats.rearmProb += mass * berry.harvestChance
  return { hp, branches: harvestBranches(berry, consumed, cud) }
}
