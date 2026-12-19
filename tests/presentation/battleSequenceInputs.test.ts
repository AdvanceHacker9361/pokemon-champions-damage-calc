import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useProgressionStore, type AttackPayload, type BerryConfig, type ProgressionEvent } from '@/presentation/store/progressionStore'
import { runBattleSequence, type SeqEvent, type SeqStepSubstituteStats } from '@/domain/calculators/BattleSequenceCalc'
import { buildPassiveSchedule, type AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import { TURN_END_ORDER, type PassiveEffect } from '@/domain/models/PassiveEffect'
import { buildSequenceEvents } from '@/presentation/hooks/battleSequence/buildSequenceEvents'
import { computeIncomingRolls } from '@/presentation/hooks/battleSequence/incomingRolls'
import { buildAutoProgressionEvent } from '@/presentation/hooks/battleSequence/autoEvents'
import { toBattleState } from '@/presentation/hooks/battleSequence/battleStates'
import {
  BERRY_ROW_EPS, SUBSTITUTE_ROW_EPS, hasSubstituteActivity, attackerBypassAbilityName,
  buildBerryRows, buildSubstituteRows,
} from '@/presentation/hooks/battleSequence/ghostRows'
import { BERRY_ROWS_TRAILING_KEY } from '@/presentation/hooks/battleSequence/types'

const FIELD: Parameters<typeof computeIncomingRolls>[0]['field'] = {
  weather: null, terrain: null, isReflect: false, isLightScreen: false,
  isAuroraVeil: false, isTrickRoom: false, isGravity: false,
}

function setupPokemon() {
  useAttackerStore.getState().setPokemon(445)
  useDefenderStore.getState().setPokemon(445)
  useAttackerStore.setState({ baseStats: { hp: 25, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 } })
  useDefenderStore.setState({ baseStats: { hp: 125, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 } })
}

function attackPayload(rolls: number[], usages = 1): AttackPayload {
  return {
    label: 'テスト', rolls, rawRolls: rolls, usages,
    minDmg: Math.min(...rolls), maxDmg: Math.max(...rolls),
    rawMin: Math.min(...rolls), rawMax: Math.max(...rolls),
    defenderMaxHp: 200, hadMultiscale: false,
    critRolls: rolls, rawCritRolls: rolls,
    critMin: Math.min(...rolls), critMax: Math.max(...rolls),
    rawCritMin: Math.min(...rolls), rawCritMax: Math.max(...rolls),
    critChance: 0, isForcedCrit: false,
  }
}

function fixedEffect(partial: Partial<PassiveEffect> & Pick<PassiveEffect, 'id' | 'side' | 'timing'>): PassiveEffect {
  return {
    kind: 'damage', amount: { type: 'fixed', value: 10 }, count: 'all', startTurn: 1,
    order: TURN_END_ORDER.custom, label: partial.id, ...partial,
  }
}

function item(partial: Partial<AutoEventItem>): AutoEventItem {
  return {
    turn: 2, side: 'defender', kind: 'damage', label: 'x', amount: 7, effectId: 'e1',
    timing: 'turnEnd', ...partial,
  }
}

describe('buildAutoProgressionEvent（合成イベントの種別ごとの構築）', () => {
  it('kind × side を ProgressionEvent の各種別に写し、id に auto: を付ける', () => {
    expect(buildAutoProgressionEvent(item({ kind: 'damage', side: 'defender' }), 3, 1))
      .toEqual({ kind: 'defenderConst', id: 'auto:e1:2:3-1', amount: 7 })
    expect(buildAutoProgressionEvent(item({ kind: 'damage', side: 'attacker' }), 3, 1))
      .toEqual({ kind: 'attackerConst', id: 'auto:e1:2:3-1', amount: 7 })
    expect(buildAutoProgressionEvent(item({ kind: 'recover', side: 'defender' }), 0, 0))
      .toEqual({ kind: 'defenderRecover', id: 'auto:e1:2:0-0', amount: 7 })
    expect(buildAutoProgressionEvent(item({ kind: 'recover', side: 'attacker' }), 0, 0))
      .toEqual({ kind: 'attackerRecover', id: 'auto:e1:2:0-0', amount: 7 })
    expect(buildAutoProgressionEvent(item({ kind: 'leechSeed', side: 'defender' }), 0, 0))
      .toEqual({ kind: 'leechSeed', id: 'auto:e1:2:0-0', direction: 'fromAttacker', amount: 7 })
    expect(buildAutoProgressionEvent(item({ kind: 'leechSeed', side: 'attacker' }), 0, 0))
      .toEqual({ kind: 'leechSeed', id: 'auto:e1:2:0-0', direction: 'fromDefender', amount: 7 })
  })
})

describe('computeIncomingRolls（攻守反転）', () => {
  beforeEach(setupPokemon)
  afterEach(() => { useProgressionStore.getState().clear() })

  const base = () => ({
    seqAttacker: toBattleState(useAttackerStore.getState()),
    seqDefender: toBattleState(useDefenderStore.getState()),
    defenderMoves: ['じしん', null, null, null], defenderMovePowers: [null, null, null, null],
    field: FIELD, crit: false, glaiveRushVulnerable: false,
  })

  it('防御側の技を、防御側を攻撃者・攻撃側を受け手として計算する', () => {
    const strong = { ...base(), moveName: 'じしん' }
    const r = computeIncomingRolls(strong)
    expect(r?.dmg).toHaveLength(16)
    expect(r?.hits).toBeUndefined()
    // 使用者（防御側）の A を上げると被ダメが増える。受け手（攻撃側）の B を上げると減る
    const atkUp = computeIncomingRolls({
      ...strong, seqDefender: { ...strong.seqDefender, baseStats: { ...strong.seqDefender.baseStats, atk: 200 } },
    })
    const defUp = computeIncomingRolls({
      ...strong, seqAttacker: { ...strong.seqAttacker, baseStats: { ...strong.seqAttacker.baseStats, def: 200 } },
    })
    expect(atkUp!.dmg[15]).toBeGreaterThan(r!.dmg[15])
    expect(defUp!.dmg[15]).toBeLessThan(r!.dmg[15])
    // 攻撃側の A は被ダメに関与しない
    const unrelated = computeIncomingRolls({
      ...strong, seqAttacker: { ...strong.seqAttacker, baseStats: { ...strong.seqAttacker.baseStats, atk: 200 } },
    })
    expect(unrelated!.dmg).toEqual(r!.dmg)
  })

  it('変化技・未知の技は null、きょけんとつげき後の受け手は被ダメ2倍', () => {
    expect(computeIncomingRolls({ ...base(), moveName: 'つるぎのまい' })).toBeNull()
    expect(computeIncomingRolls({ ...base(), moveName: 'そんな技はない' })).toBeNull()
    const normal = computeIncomingRolls({ ...base(), moveName: 'じしん' })!
    const doubled = computeIncomingRolls({ ...base(), moveName: 'じしん', glaiveRushVulnerable: true })!
    expect(doubled.dmg).toEqual(normal.dmg.map(d => d * 2))
  })

  it('連続技は hits を返し、dmg は 1 発目', () => {
    const r = computeIncomingRolls({ ...base(), moveName: 'ドラゴンアロー', defenderMoves: ['ドラゴンアロー', null, null, null] })
    expect(r?.hits).toHaveLength(2)
    expect(r?.dmg).toEqual(r?.hits?.[0])
    expect(r?.hitCountDist).toBeUndefined()
  })
})

describe('buildSequenceEvents（usage → perAttack → turnEnd → trailing）', () => {
  beforeEach(setupPokemon)
  afterEach(() => { useProgressionStore.getState().clear() })

  function build(events: ProgressionEvent[], effects: PassiveEffect[]) {
    const attacker = useAttackerStore.getState()
    const defender = useDefenderStore.getState()
    const passiveSchedule = buildPassiveSchedule(events, effects, {
      attackerMaxHp: 100, defenderMaxHp: 200, attackerTypes: attacker.types, defenderTypes: defender.types,
    })
    return buildSequenceEvents({
      events, attacker, defender, field: FIELD, passiveSchedule, attackerMaxHp: 100, defenderMaxHp: 200,
    })
  }

  const atk = (id: string, usages: number): ProgressionEvent => ({
    kind: 'attack', id, ...attackPayload([50, 60], usages),
  })

  it('start → usage ごとに 与ダメ → 攻撃側perAttack → ターン末 → 末尾の追加ターン', () => {
    const built = build([atk('a1', 2)], [
      fixedEffect({ id: 'start', side: 'defender', timing: 'start', count: 1 }),
      fixedEffect({ id: 'pa', side: 'attacker', timing: 'perAttack' }),
      fixedEffect({ id: 'te', side: 'defender', timing: 'turnEnd', count: 3 }),
    ])
    expect(built.labels).toEqual([
      '開始時 start 防−10',
      '与ダメ テスト 1/2',
      'T1攻撃後 pa 攻−10',
      'T1末 te 防−10',
      '与ダメ テスト 2/2',
      'T2攻撃後 pa 攻−10',
      'T2末 te 防−10',
      'T3末 te 防−10',
    ])
    expect(built.stepEventIds[0]).toBe('__start__')
    expect(built.stepEventIds.slice(1, 7)).toEqual(['a1', 'a1', 'a1', 'a1', 'a1', 'a1'])
    expect(built.stepEventIds[7]).toBe(BERRY_ROWS_TRAILING_KEY)
    expect(built.seqEvents.map(e => e.kind)).toEqual([
      'defenderConst', 'attack', 'attackerConst', 'defenderConst',
      'attack', 'attackerConst', 'defenderConst', 'defenderConst',
    ])
    // resolved: 与ダメ行は 1 件（usages 展開は行にしない）、自動行は auto: id で turn 付き
    expect(built.resolved.filter(r => !r.auto)).toHaveLength(1)
    const autos = built.resolved.filter(r => r.auto)
    expect(autos.map(r => r.turn)).toEqual([0, 1, 1, 2, 2, 3])
    expect(autos.every(r => r.event.id.startsWith('auto:'))).toBe(true)
  })

  it('attack 以外はイベント直後に 防御側perAttack → ターン末 を挟む', () => {
    const events: ProgressionEvent[] = [{ kind: 'setupTurn', id: 's1', side: 'attacker' }, atk('a1', 1)]
    const built = build(events, [fixedEffect({ id: 'te', side: 'defender', timing: 'turnEnd', count: 2 })])
    expect(built.labels).toEqual(['攻撃側補助技使用', 'T1末 te 防−10', '与ダメ テスト', 'T2末 te 防−10'])
    expect(built.stepEventIds).toEqual(['s1', 's1', 'a1', 'a1'])
  })

  it('通常パスと急所パスで 与ダメ以外は同一参照を共有する', () => {
    const built = build([atk('a1', 1), { kind: 'painSplit', id: 'p1', attackerHp: 1 }], [])
    expect(built.seqEvents[1]).toBe(built.critSeqEvents[1])
    expect(built.seqEvents).toHaveLength(built.critSeqEvents.length)
    const events: ProgressionEvent[] = [{ kind: 'defenderConst', id: 'c1', amount: 5 }]
    const b2 = build(events, [fixedEffect({ id: 'te', side: 'defender', timing: 'turnEnd', count: 'all' })])
    b2.seqEvents.forEach((e, i) => expect(b2.critSeqEvents[i]).toBe(e))
  })
})

describe('ゴースト行判定（EPS 0.0005）', () => {
  const baseResult = runBattleSequence([{ kind: 'setupTurn', side: 'attacker' }], 100, 100)
  const stats = (patch: Partial<SeqStepSubstituteStats>): SeqStepSubstituteStats => ({
    upProb: 0, minHp: null, maxHp: null, createdProb: 0, failedProb: 0, failedExistingProb: 0,
    brokenProb: 0, hitProb: 0, bypassedProb: 0, ...patch,
  })
  const berryCfg = (amount: number): BerryConfig => ({ amount, thresholdPct: 50, cudChew: false, harvestChance: 0 })
  const seqEvents: SeqEvent[] = [{ kind: 'setupTurn', side: 'attacker' }]

  it('EPS は 0.0005', () => {
    expect(BERRY_ROW_EPS).toBe(0.0005)
    expect(SUBSTITUTE_ROW_EPS).toBe(0.0005)
  })

  it('みがわり: ちょうど EPS は活動なし、超えると活動あり（5 指標とも）', () => {
    expect(hasSubstituteActivity(stats({}))).toBe(false)
    for (const key of ['createdProb', 'failedProb', 'hitProb', 'brokenProb', 'bypassedProb'] as const) {
      expect(hasSubstituteActivity(stats({ [key]: 0.0005 }))).toBe(false)
      expect(hasSubstituteActivity(stats({ [key]: 0.00050001 }))).toBe(true)
    }
    // upProb / failedExistingProb 単独は活動に数えない
    expect(hasSubstituteActivity(stats({ upProb: 1, failedExistingProb: 1 }))).toBe(false)
  })

  it('きのみ行: trigger / rearm のどちらかが EPS 超で表示、amount<=0 の側は出さない', () => {
    const withBerry = (def: { triggerProb: number; rearmProb: number }) => ({
      ...baseResult,
      steps: [{
        ...baseResult.steps[0],
        berry: {
          defender: { triggerProb: def.triggerProb, healExpected: 3, rearmProb: def.rearmProb, cudProb: 0 },
          attacker: { triggerProb: 1, healExpected: 3, rearmProb: 1, cudProb: 0 },
        },
      }],
    })
    const rows = (r: ReturnType<typeof withBerry>, def: number, atk: number) =>
      buildBerryRows(r, ['ev1'], seqEvents, berryCfg(def), berryCfg(atk))
    expect(rows(withBerry({ triggerProb: 0.0005, rearmProb: 0.0005 }), 40, 0)).toEqual({})
    const hit = rows(withBerry({ triggerProb: 0.00051, rearmProb: 0 }), 40, 0)
    expect(hit.ev1).toHaveLength(1)
    expect(hit.ev1[0]).toMatchObject({ side: 'defender', stepKind: 'setupTurn', amount: 40, triggerProb: 0.00051 })
    expect(rows(withBerry({ triggerProb: 0, rearmProb: 0.00051 }), 40, 0).ev1).toHaveLength(1)
    // 防御側 → 攻撃側の順
    expect(rows(withBerry({ triggerProb: 1, rearmProb: 0 }), 40, 20).ev1.map(r => r.side)).toEqual(['defender', 'attacker'])
    // 添字に対応する id が無ければ末尾キー
    expect(buildBerryRows(withBerry({ triggerProb: 1, rearmProb: 0 }), [], seqEvents, berryCfg(40), berryCfg(0)))
      .toHaveProperty(BERRY_ROWS_TRAILING_KEY)
  })

  it('みがわり行: 貫通理由は bypassedProb が EPS 超のときだけ付く', () => {
    const withSub = (bypassedProb: number) => ({
      ...baseResult,
      steps: [{
        ...baseResult.steps[0],
        substitute: { defender: stats({ bypassedProb, hitProb: 0.5 }), attacker: stats({}) },
      }],
    })
    const reasons = new Map([[0, '音技']])
    expect(buildSubstituteRows(withSub(0.0005), ['ev1'], seqEvents, reasons).ev1[0].bypassReason).toBeUndefined()
    expect(buildSubstituteRows(withSub(0.00051), ['ev1'], seqEvents, reasons).ev1[0].bypassReason).toBe('音技')
    // 活動のない側（attacker）は行を出さない
    expect(buildSubstituteRows(withSub(0.00051), ['ev1'], seqEvents, reasons).ev1).toHaveLength(1)
  })

  it('貫通特性名: すりぬけ/すじがねいりはそのまま、それ以外は「特性」', () => {
    expect(attackerBypassAbilityName('すじがねいり')).toBe('すじがねいり')
    expect(attackerBypassAbilityName('すりぬけ')).toBe('すりぬけ')
    expect(attackerBypassAbilityName('いかく')).toBe('特性')
  })
})
