import { isKnownEventKind, type ProgressionEvent } from '../progressionStore'
import type { PassiveEffect } from '@/domain/models/PassiveEffect'
import type { ProgressionSnapshot } from './types'

function clonePerHit(arr: number[][] | undefined): number[][] | undefined {
  return arr ? arr.map(h => [...h]) : undefined
}

function cloneProgressionEvent(ev: ProgressionEvent): ProgressionEvent {
  if (ev.kind === 'substitute') {
    // 不正な side は防御側として復元する
    return { ...ev, side: ev.side === 'attacker' ? 'attacker' : 'defender' }
  }
  if (ev.kind === 'rearmBerry') {
    // 旧データ（side フィールドを持たない永続化）は防御側として復元する
    return { ...ev, side: ev.side ?? 'defender' }
  }
  if (ev.kind === 'attack') {
    return {
      ...ev,
      ...(ev.damageRule && { damageRule: { ...ev.damageRule } }),
      rolls: [...ev.rolls],
      rawRolls: [...ev.rawRolls],
      critRolls: [...ev.critRolls],
      rawCritRolls: [...ev.rawCritRolls],
      pbParentRolls: ev.pbParentRolls ? [...ev.pbParentRolls] : undefined,
      pbParentCritRolls: ev.pbParentCritRolls ? [...ev.pbParentCritRolls] : undefined,
      pbParentRawRolls: ev.pbParentRawRolls ? [...ev.pbParentRawRolls] : undefined,
      pbParentRawCritRolls: ev.pbParentRawCritRolls ? [...ev.pbParentRawCritRolls] : undefined,
      pbChildRolls: ev.pbChildRolls ? [...ev.pbChildRolls] : undefined,
      pbChildCritRolls: ev.pbChildCritRolls ? [...ev.pbChildCritRolls] : undefined,
      variableHitDist: ev.variableHitDist ? ev.variableHitDist.map(d => ({ ...d })) : undefined,
      perHitRolls: clonePerHit(ev.perHitRolls),
      perHitRawRolls: clonePerHit(ev.perHitRawRolls),
      perHitCritRolls: clonePerHit(ev.perHitCritRolls),
      perHitRawCritRolls: clonePerHit(ev.perHitRawCritRolls),
    }
  }
  return { ...ev }
}

function clonePassiveEffect(e: PassiveEffect): PassiveEffect {
  return { ...e, amount: { ...e.amount } }
}

export function cloneProgressionSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  return {
    // 未知の種別（新しい版で保存されたデータ等）は描画・計算で扱えないため取り除く
    events: p.events.filter(ev => isKnownEventKind(ev.kind)).map(cloneProgressionEvent),
    passiveEffects: p.passiveEffects ? p.passiveEffects.map(clonePassiveEffect) : undefined,
    // 旧フィールドは移行入力としてのみ引き継ぐ（存在するときだけ複製する）
    ...(p.constDmg !== undefined ? { constDmg: p.constDmg } : {}),
    ...(p.constRec !== undefined ? { constRec: p.constRec } : {}),
    ...(p.poisonTurns !== undefined ? { poisonTurns: p.poisonTurns } : {}),
    // 旧きのみフィールドも移行入力としてのみ引き継ぐ
    ...(p.constRecBerry !== undefined ? { constRecBerry: p.constRecBerry } : {}),
    ...(p.constRecBerryThresholdPct !== undefined ? { constRecBerryThresholdPct: p.constRecBerryThresholdPct } : {}),
    ...(p.berryCudChew !== undefined ? { berryCudChew: p.berryCudChew } : {}),
    ...(p.berryHarvestChance !== undefined ? { berryHarvestChance: p.berryHarvestChance } : {}),
    defenderBerry: p.defenderBerry ? { ...p.defenderBerry } : undefined,
    attackerBerry: p.attackerBerry ? { ...p.attackerBerry } : undefined,
    attackerStartHp: p.attackerStartHp,
    defenderStartHp: p.defenderStartHp,
  }
}
