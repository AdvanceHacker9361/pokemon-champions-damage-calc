import type { SeqEvent } from './types'
import { advanceBerry } from './berry'
import { createHitTransitions } from './hits'
import { iterDist } from './distribution'
import { clamp, type BattleState } from './state'

export function createTransition(state: BattleState) {
  const { codec, outcome, attackerMaxHp, defenderMaxHp, aBerry, dBerry,
    triggerD, triggerA, afterAttackerHpChange, recordAttackerFaint } = state
  const { hasSubstitute, dec, sinkFor, dSubCost, aSubCost } = codec
  const { applyMultiHit, applyRoll } = createHitTransitions(state)

  return (joint: Map<number, number>, ev: SeqEvent) => {
    const { stepA, stepD, subA, subD } = state.stats
    const next = new Map<number, number>()
    const addLive = sinkFor(next)

    // みがわり: ステップ開始時に身代わりがある質量を、攻撃が受けたか貫通したかで集計
    if (hasSubstitute && (ev.kind === 'attack' || ev.kind === 'multiHit' || ev.kind === 'incoming')) {
      const targetDefender = ev.kind !== 'incoming'
      const stats = targetDefender ? subD : subA
      for (const [key, p] of joint) {
        const st = dec(key)
        if ((targetDefender ? st.dSub : st.aSub) <= 0) continue
        if (ev.bypassSubstitute === true) stats.bypassedProb += p
        else stats.hitProb += p
      }
    }

    // 連続技はヒット単位の連鎖DPをイベント単位で適用（マス単位の switch は通らない）
    const multi = ev.kind === 'multiHit' || (ev.kind === 'incoming' && !!ev.hits?.length)
    if (multi) {
      if (ev.hits) applyMultiHit(joint, ev, ev.hits, addLive)
      return finishTurn(state, ev, next)
    }

    for (const [key, p] of joint) {
      const { a, d, dState, aState, dSub, aSub } = dec(key)

      switch (ev.kind) {
        case 'attack':
        case 'incoming': {
          for (const [r, rp] of iterDist(ev.dmg)) {
            applyRoll(a, d, dState, aState, dSub, aSub, p * rp, r, ev, addLive)
          }
          break
        }
        case 'setupTurn':
        case 'megaEvolve': {
          addLive(a, d, dState, aState, dSub, aSub, p)
          break
        }
        case 'substitute': {
          // 失敗: 既に身代わりあり / 現在HP ≤ floor(maxHP/4)（コスト0＝最大HP<4 も失敗）
          const defender = ev.side === 'defender'
          const stats = defender ? subD : subA
          const cost = defender ? dSubCost : aSubCost
          const existing = (defender ? dSub : aSub) > 0
          if (existing || cost <= 0 || (defender ? d : a) <= cost) {
            stats.failedProb += p
            if (existing) stats.failedExistingProb += p
            addLive(a, d, dState, aState, dSub, aSub, p)
            break
          }
          stats.createdProb += p
          if (defender) {
            const t = triggerD(d - cost, dState, p)
            addLive(a, t.hp, t.state, aState, cost, aSub, p)
          } else {
            const t = triggerA(a - cost, aState, p)
            addLive(t.hp, d, dState, t.state, dSub, cost, p)
          }
          break
        }
        case 'painSplit': {
          if (ev.attackerHp !== undefined) {
            // 攻撃側HP固定（総合累積モード）: 防御側のみ均し、攻撃側HPは不変
            const nd0 = clamp(Math.floor((ev.attackerHp + d) / 2), 0, defenderMaxHp)
            const t = triggerD(nd0, dState, p)
            addLive(a, t.hp, t.state, aState, dSub, aSub, p)
          } else {
            const v = Math.floor((a + d) / 2)
            const na = clamp(v, 0, attackerMaxHp)
            const nd0 = clamp(v, 0, defenderMaxHp)
            const t = triggerD(nd0, dState, p)
            const ta = afterAttackerHpChange(a, na, aState, p)
            addLive(ta.hp, t.hp, t.state, ta.state, dSub, aSub, p)
          }
          break
        }
        case 'defenderConst': {
          const nd0 = d - ev.amount
          if (nd0 <= 0) outcome.koProb += p
          else {
            const t = triggerD(nd0, dState, p)
            addLive(a, t.hp, t.state, aState, dSub, aSub, p)
          }
          break
        }
        case 'attackerConst': {
          const na = a - ev.amount
          if (na <= 0) recordAttackerFaint(d, p)
          else {
            const ta = afterAttackerHpChange(a, na, aState, p)
            addLive(ta.hp, d, dState, ta.state, dSub, aSub, p)
          }
          break
        }
        case 'defenderRecover': {
          addLive(a, clamp(d + ev.amount, 0, defenderMaxHp), dState, aState, dSub, aSub, p)
          break
        }
        case 'attackerRecover': {
          addLive(clamp(a + ev.amount, 0, attackerMaxHp), d, dState, aState, dSub, aSub, p)
          break
        }
        case 'rearmBerry': {
          // リサイクル等: 消費済みのきのみを未消費に戻す（はんすう予約カウントは維持）
          if ((ev.side ?? 'defender') === 'attacker') {
            if (aBerry.active && aBerry.consumedOf(aState) === 1) stepA.rearmProb += p
            addLive(a, d, dState, aBerry.pack(0, aBerry.cudOf(aState)), dSub, aSub, p)
          } else {
            if (dBerry.active && dBerry.consumedOf(dState) === 1) stepD.rearmProb += p
            addLive(a, d, dBerry.pack(0, dBerry.cudOf(dState)), aState, dSub, aSub, p)
          }
          break
        }
        case 'leechSeed': {
          // 宿り木ティック: 被ダメ側の残HPで実ダメをクランプ、同量を植え主が回復
          if (ev.direction === 'fromAttacker') {
            const actual = Math.min(ev.amount, d)
            const nd0 = d - actual
            const na = clamp(a + actual, 0, attackerMaxHp)
            if (nd0 <= 0) outcome.koProb += p
            else {
              const t = triggerD(nd0, dState, p)
              addLive(na, t.hp, t.state, aState, dSub, aSub, p) // 攻撃側はHP上昇なのできのみは発動しない
            }
          } else {
            const actual = Math.min(ev.amount, a)
            const na = a - actual
            const nd = clamp(d + actual, 0, defenderMaxHp)
            if (na <= 0) recordAttackerFaint(nd, p)
            else {
              const ta = afterAttackerHpChange(a, na, aState, p)
              addLive(ta.hp, nd, dState, ta.state, dSub, aSub, p) // 防御側はHP上昇なのできのみは発動しない
            }
          }
          break
        }
      }
    }

    return finishTurn(state, ev, next)
  }
}

function finishTurn(state: BattleState, ev: SeqEvent, joint: Map<number, number>) {
  const { attackerMaxHp, defenderMaxHp, aBerry, dBerry, codec } = state
  const { stepA, stepD } = state.stats
  // 攻撃・補助技イベント = ターン境界。はんすう再発動・しゅうかく再装填を両側独立に処理。
  // noTurnBoundary 付き攻撃（1ターン内の中間ヒット）はターンを終了させない。
  const isTurnBoundary =
    ((ev.kind === 'attack' || ev.kind === 'multiHit') && ev.noTurnBoundary !== true) ||
    ev.kind === 'setupTurn' || ev.kind === 'substitute'
  const needsBoundary =
    (dBerry.active && (dBerry.cudEnabled || dBerry.harvestChance > 0)) ||
    (aBerry.active && (aBerry.cudEnabled || aBerry.harvestChance > 0))
  if (!isTurnBoundary || !needsBoundary) return joint

  const after = new Map<number, number>()
  const addAfter = codec.sinkFor(after)
  for (const [key, p] of joint) {
    const { a, d, dState, aState, dSub, aSub } = codec.dec(key)
    const defender = advanceBerry(dBerry, stepD, defenderMaxHp, d, dState, p)
    const attacker = advanceBerry(aBerry, stepA, attackerMaxHp, a, aState, p)
    for (const db of defender.branches) {
      for (const ab of attacker.branches) {
        addAfter(attacker.hp, defender.hp, db.state, ab.state, dSub, aSub, p * db.prob * ab.prob)
      }
    }
  }
  return after
}
