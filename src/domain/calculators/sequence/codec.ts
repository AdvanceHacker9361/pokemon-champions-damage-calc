import type { SeqEvent } from './types'

export function createCodec(
  events: SeqEvent[], attackerMaxHp: number, defenderMaxHp: number, dUnit: number, aUnit: number,
) {
  // 反射元の本体ダメージだけを下位桁に保存。生存時は必ず最大HP未満。
  const unit = events.some(e => 'trackDamage' in e && e.trackDamage) ? Math.max(attackerMaxHp, defenderMaxHp) + 1 : 1
  const stride = defenderMaxHp + 1

  // みがわり: その側の substitute イベントがあるときだけ身代わりHP（0〜floor(maxHP/4)）を状態に持つ
  const hasSubstitute = events.some(ev => ev.kind === 'substitute')
  const dSubCost = Math.floor(defenderMaxHp / 4)
  const aSubCost = Math.floor(attackerMaxHp / 4)
  const dSubUnit = events.some(ev => ev.kind === 'substitute' && ev.side === 'defender') ? dSubCost + 1 : 1
  const aSubUnit = events.some(ev => ev.kind === 'substitute' && ev.side === 'attacker') ? aSubCost + 1 : 1

  /**
   * 反射元があるときだけ以下の値に unit を掛け、本体ダメージを加える。
   * key = ((((aHP * stride + dHP) * dUnit + dState) * aUnit + aState) * dSubUnit + dSub) * aSubUnit + aSub
   * みがわりイベントが無い側の SubUnit は 1 なので、みがわりなしの構成では従来の key に完全に退化する。
   */
  const enc = (a: number, d: number, dState = 0, aState = 0, dSub = 0, aSub = 0, received = 0): number =>
    (((((a * stride + d) * dUnit + dState) * aUnit + aState) * dSubUnit + dSub) * aSubUnit + aSub) * unit + received

  const dec = (key: number): {
    a: number; d: number; dState: number; aState: number; dSub: number; aSub: number; received: number
  } => {
    const received = unit === 1 ? 0 : key % unit
    let rest = unit === 1 ? key : Math.floor(key / unit)
    const aSub = aSubUnit === 1 ? 0 : rest % aSubUnit
    if (aSubUnit !== 1) rest = Math.floor(rest / aSubUnit)
    const dSub = dSubUnit === 1 ? 0 : rest % dSubUnit
    if (dSubUnit !== 1) rest = Math.floor(rest / dSubUnit)
    const aState = aUnit === 1 ? 0 : rest % aUnit
    if (aUnit !== 1) rest = Math.floor(rest / aUnit)
    const dState = dUnit === 1 ? 0 : rest % dUnit
    const baseAD = dUnit === 1 ? rest : Math.floor(rest / dUnit)
    return { received, a: Math.floor(baseAD / stride), d: baseAD % stride, dState, aState, dSub, aSub }
  }

  function sinkFor(target: Map<number, number>): LiveSink {
    return (a, d, dState, aState, dSub, aSub, p, received) => {
      const key = enc(a, d, dState, aState, dSub, aSub, received)
      target.set(key, (target.get(key) ?? 0) + p)
    }
  }

  return { enc, dec, hasSubstitute, dSubCost, aSubCost, sinkFor }
}

export type LiveSink = (
  a: number, d: number, dState: number, aState: number, dSub: number, aSub: number, p: number, received?: number,
) => void
