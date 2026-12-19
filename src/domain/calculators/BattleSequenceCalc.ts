/**
 * バトルシーケンス計算（攻撃側HP × 防御側HP の2D同時分布DP）
 *
 * 攻撃側が複数ターンにわたって技を撃つ間に、防御側からの反撃（被ダメ）や
 * 痛み分け（両者HPの平均化）を挟むシナリオを、(攻撃側HP, 防御側HP) の
 * 同時確率分布を時系列で変換することで正確にシミュレートする。
 *
 * 例: メガゲンガー vs カバルドン
 *   T1: ゲンガー鬼火（防御側に火傷）→ カバルドンの地震を耐える（被ダメ）
 *   T2: 痛み分け（両HP平均化）→ さらに地震を耐える（被ダメ）
 *   T3: 祟り目（威力130）でカバルドン撃破できるか？
 *
 * 痛み分けで両HPが結合するため、防御側だけの1D分布では表現できない。
 *
 * defenderBerry / attackerBerry オプション指定時は「オボン相当」の1回限り条件回復を再現する:
 *   その側のHPが threshold 以下へ **減少した** 時点で amount だけ回復し、以後発動しない。
 *   両側それぞれ独立のきのみ状態（消費フラグ + はんすう cud カウント）を状態キーへ packing する。
 */

import { createResults } from './sequence/results'
import { clamp, createBattleState } from './sequence/state'
import { createTransition } from './sequence/transition'
import type { BattleSequenceResult, RunSequenceOptions, SeqEvent } from './sequence/types'

export type * from './sequence/types'
export { collapseMultiHitDist, extractDefenderDamageDistribution } from './sequence/distribution'

/**
 * バトルシーケンスを実行し、各ステップ後のHP分布と最終的な撃破/生存確率を返す。
 *
 * 状態は (攻撃側HP, 防御側HP[, 防御側きのみ状態][, 攻撃側きのみ状態]) の同時分布を
 * `Map<number, number>` で保持する。
 *   key = ((aHP * stride + dHP) * dUnit + dState) * aUnit + aState
 *   dUnit / aUnit = きのみなし:1 / はんすうなし:2 / はんすうあり:6
 * きのみを使わない構成では両 unit = 1 となり key = aHP * stride + dHP に退化する。
 * `substitute` イベントがある側は身代わりHP（0〜floor(maxHP/4)）も key の末尾へ packing する
 * （詳細はsequence/codec.ts。みがわりイベントが無い構成では従来の key と完全に同一）。
 * 両者HP > 0 のマスのみ live として保持し、
 * 防御側が0以下 → koProb（吸収）、攻撃側が0以下 → faintProb（吸収）。
 */
export function runBattleSequence(
  events: SeqEvent[],
  attackerMaxHp: number,
  defenderMaxHp: number,
  opts: RunSequenceOptions = {},
): BattleSequenceResult {
  const state = createBattleState(events, attackerMaxHp, defenderMaxHp, opts)
  const { triggerD, triggerA, outcome, recordAttackerFaint, codec } = state
  const transition = createTransition(state)
  const results = createResults(state)
  const a0 = clamp(opts.attackerStartHp ?? attackerMaxHp, 0, attackerMaxHp)
  const d0 = clamp(opts.defenderStartHp ?? defenderMaxHp, 0, defenderMaxHp)

  // 初期状態でも HP ≤ threshold ならきのみを即発動
  const initD = triggerD(d0, 0, 1)
  const initA = triggerA(a0, 0, 1)
  let joint = new Map<number, number>()
  if (a0 === 0 && d0 === 0) outcome.bothFaint = 1
  else if (a0 === 0) recordAttackerFaint(initD.hp, 1)
  else if (d0 === 0) outcome.koProb = 1
  else joint.set(codec.enc(initA.hp, initD.hp, initD.state, initA.state), 1)

  for (let i = 0; i < events.length; i++) {
    joint = transition(joint, events[i])
    results.recordStep(joint, opts.labels?.[i] ?? `ステップ ${i + 1}`)
  }
  return results.finish(joint)
}
