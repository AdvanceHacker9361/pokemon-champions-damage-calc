import { VARIABLE_MULTI_HIT_DIST } from '@/domain/calculators/KoProbabilityCalc'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { defaultBerryConfig, normalizeBerryConfig, type ProgressionEvent } from '../progressionStore'
import { TURN_END_ORDER, type PassiveEffect } from '@/domain/models/PassiveEffect'
import type { ProgressionSnapshot } from './types'
import { genId } from './genId'

/**
 * 旧 +加算 では固定連続技だけが1発のロールを保存し、usages に総ヒット数を入れていた。
 * 旧ラベルと技データで識別でき、使用回数に割り切れるものだけ復元する。
 * ばけのかわ等の合算済みデータ・手動の端数は推測で書き換えない。
 */
function migrateFixedHits(ev: ProgressionEvent): ProgressionEvent {
  if (ev.kind !== 'attack' || !ev.moveName || ev.perHitRolls || ev.variableHitDist ||
      ev.pbChildRolls || ev.firstHitFixedDamage || ev.firstHitNullified) return ev
  const suffix = ` の ${ev.moveName}`
  if (!ev.label.endsWith(suffix) && !ev.label.endsWith(suffix + '(急所)')) return ev
  const multi = MoveRepository.findByName(ev.moveName)?.multiHit
  if (multi?.type !== 'fixed' || multi.count < 2 || ev.usages < multi.count || ev.usages % multi.count !== 0) return ev

  const count = multi.count
  const hits = (first: number[], raw: number[]) =>
    Array.from({ length: count }, (_, i) => [...(i === 0 ? first : raw)])
  const total = (first: number[], raw: number[]) => first.map((v, i) => v + raw[i] * (count - 1))
  const rolls = total(ev.rolls, ev.rawRolls)
  const rawRolls = total(ev.rawRolls, ev.rawRolls)
  const critRolls = total(ev.critRolls, ev.rawCritRolls)
  const rawCritRolls = total(ev.rawCritRolls, ev.rawCritRolls)
  return {
    ...ev,
    label: `${ev.label}(${count}発)`, usages: ev.usages / count,
    perHitRolls: hits(ev.rolls, ev.rawRolls), perHitRawRolls: hits(ev.rawRolls, ev.rawRolls),
    perHitCritRolls: hits(ev.critRolls, ev.rawCritRolls), perHitRawCritRolls: hits(ev.rawCritRolls, ev.rawCritRolls),
    rolls, rawRolls, critRolls, rawCritRolls,
    minDmg: rolls[0], maxDmg: rolls[rolls.length - 1],
    rawMin: rawRolls[0], rawMax: rawRolls[rawRolls.length - 1],
    critMin: critRolls[0], critMax: critRolls[critRolls.length - 1],
    rawCritMin: rawCritRolls[0], rawCritMax: rawCritRolls[rawCritRolls.length - 1],
  }
}

/** v5.0.1: 旧標準分布のみを新しい標準分布に移行する。 */
function migrateVariableHits(ev: ProgressionEvent): ProgressionEvent {
  if (ev.kind !== 'attack' || ev.variableHitDist?.length !== 4) return ev
  const dist = ev.variableHitDist
  const isLegacy = VARIABLE_MULTI_HIT_DIST.every(({ hits }) =>
    dist.some(d => d.hits === hits && d.prob === (hits <= 3 ? 1 / 3 : 1 / 6)),
  )
  return isLegacy ? { ...ev, variableHitDist: VARIABLE_MULTI_HIT_DIST.map(d => ({ ...d })) } : ev
}

/**
 * 旧フィールド（constDmg / constRec / poisonTurns / leechSeed イベント）から
 * 常時効果（passiveEffects）を生成する移行処理（V3.18.0）。
 *
 * `passiveEffects` が定義済みなら常時効果の移行のみ省略し、固定連続技ときのみは独立に移行する。
 * 移行後は旧数値フィールドを 0 にし、旧 `leechSeed` イベントは時系列から取り除く。
 */
export function migrateProgressionSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  // きのみの移行は常時効果の移行と独立（V3.18.0 期のスナップショットは
  // passiveEffects を持ちつつ旧きのみフィールドだけを持つため）
  const events = p.events.map(migrateFixedHits).map(migrateVariableHits)
  const berryMigrated = migrateBerrySnapshot(events.some((e, i) => e !== p.events[i]) ? { ...p, events } : p)
  if (berryMigrated.passiveEffects !== undefined) return berryMigrated
  return migratePassiveSnapshot(berryMigrated)
}

/**
 * 旧・防御側専用きのみフィールド（constRecBerry ほか）から
 * 両側の `BerryConfig` を生成する移行処理（V3.18.1）。冪等。
 */
function migrateBerrySnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  if (p.defenderBerry !== undefined && p.attackerBerry !== undefined) return p
  const defenderBerry = p.defenderBerry ?? normalizeBerryConfig({
    amount: p.constRecBerry ?? 0,
    thresholdPct: p.constRecBerryThresholdPct ?? 50,
    cudChew: p.berryCudChew ?? false,
    harvestChance: p.berryHarvestChance ?? 0,
  })
  return {
    ...p,
    defenderBerry,
    attackerBerry: p.attackerBerry ?? defaultBerryConfig(),
    constRecBerry: 0,
    constRecBerryThresholdPct: 50,
    berryCudChew: false,
    berryHarvestChance: 0,
  }
}

function migratePassiveSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {

  const passiveEffects: PassiveEffect[] = []
  if (p.constDmg !== undefined && p.constDmg > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'damage',
      amount: { type: 'fixed', value: p.constDmg },
      timing: 'start', count: 1, startTurn: 1,
      order: TURN_END_ORDER.custom, label: '定数ダメ（移行）',
    })
  }
  if (p.constRec !== undefined && p.constRec > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'recover',
      amount: { type: 'fixed', value: p.constRec },
      timing: 'turnEnd', count: 'all', startTurn: 1,
      order: TURN_END_ORDER.itemHeal, label: '定数回復（移行）',
    })
  }
  if (p.poisonTurns !== undefined && p.poisonTurns > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'damage',
      amount: { type: 'toxic' },
      timing: 'turnEnd', count: p.poisonTurns, startTurn: 1,
      order: TURN_END_ORDER.poison, presetKey: 'toxic', label: 'もうどく（移行）',
    })
  }

  const events: ProgressionEvent[] = []
  for (const ev of p.events) {
    if (ev.kind !== 'leechSeed') {
      events.push(ev)
      continue
    }
    passiveEffects.push({
      id: genId(),
      // direction は植え主の側。常時効果の side は被ダメ側
      side: ev.direction === 'fromAttacker' ? 'defender' : 'attacker',
      kind: 'leechSeed',
      amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
      timing: 'turnEnd', count: 1, startTurn: 1,
      order: TURN_END_ORDER.leechSeed, presetKey: 'leechSeed', label: 'やどりぎ（移行）',
    })
  }

  return { ...p, events, passiveEffects, constDmg: 0, constRec: 0, poisonTurns: 0 }
}
