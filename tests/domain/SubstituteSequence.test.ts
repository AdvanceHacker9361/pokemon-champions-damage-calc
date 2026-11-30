import { describe, expect, it } from 'vitest'
import {
  runBattleSequence,
  extractDefenderDamageDistribution,
  type SeqEvent,
  type BattleSequenceResult,
} from '@/domain/calculators/BattleSequenceCalc'

const HP = 200 // 身代わりコスト = 50

const sub = (side: 'attacker' | 'defender'): SeqEvent => ({ kind: 'substitute', side })
const atk = (dmg: number[], extra: Partial<Extract<SeqEvent, { kind: 'attack' }>> = {}): SeqEvent =>
  ({ kind: 'attack', dmg, ...extra })
const inc = (dmg: number[], extra: Partial<Extract<SeqEvent, { kind: 'incoming' }>> = {}): SeqEvent =>
  ({ kind: 'incoming', dmg, ...extra })

function single(dist: Map<number, number>): number {
  expect(dist.size).toBe(1)
  return Array.from(dist.keys())[0]
}

function totalMass(r: BattleSequenceResult): number {
  // koProb/faintProb は両者瀕死を二重計上するので bothFaint を引く
  return r.defenderKoProb + r.attackerFaintProb - r.bothFaintProb + r.bothAliveProb
}

describe('みがわり: 作成', () => {
  it('HP 200 → 150、身代わりHP 50', () => {
    const r = runBattleSequence([sub('defender')], HP, HP)
    const s = r.steps[0]
    expect(single(s.defenderHpDist)).toBe(150)
    expect(s.substitute?.defender.createdProb).toBeCloseTo(1)
    expect(s.substitute?.defender.failedProb).toBe(0)
    expect(s.substitute?.defender.upProb).toBeCloseTo(1)
    expect(s.substitute?.defender.minHp).toBe(50)
    expect(s.substitute?.defender.maxHp).toBe(50)
    // 攻撃側は無関係
    expect(s.substitute?.attacker.upProb).toBe(0)
    expect(s.substitute?.attacker.minHp).toBeNull()
  })

  it('現在HP ≤ 1/4 なら失敗（HP不変）、1/4 + 1 なら成功', () => {
    const fail = runBattleSequence([sub('defender')], HP, HP, { defenderStartHp: 50 })
    expect(single(fail.steps[0].defenderHpDist)).toBe(50)
    expect(fail.steps[0].substitute?.defender.failedProb).toBeCloseTo(1)
    expect(fail.steps[0].substitute?.defender.failedExistingProb).toBe(0)
    expect(fail.steps[0].substitute?.defender.upProb).toBe(0)

    const ok = runBattleSequence([sub('defender')], HP, HP, { defenderStartHp: 51 })
    expect(single(ok.steps[0].defenderHpDist)).toBe(1)
    expect(ok.steps[0].substitute?.defender.createdProb).toBeCloseTo(1)
  })

  it('既に身代わりがあれば失敗（HPも身代わりHPも不変）', () => {
    const r = runBattleSequence([sub('defender'), sub('defender')], HP, HP)
    const s = r.steps[1]
    expect(single(s.defenderHpDist)).toBe(150)
    expect(s.substitute?.defender.failedProb).toBeCloseTo(1)
    expect(s.substitute?.defender.failedExistingProb).toBeCloseTo(1)
    expect(s.substitute?.defender.maxHp).toBe(50)
  })

  it('作成によるHP減少できのみ（しきい値）が発動する', () => {
    const r = runBattleSequence([sub('defender')], HP, HP, {
      defenderStartHp: 140,
      defenderBerry: { threshold: 100, amount: 50 },
    })
    // 140 → 90（≤100 でオボン +50）→ 140
    expect(single(r.steps[0].defenderHpDist)).toBe(140)
    expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1)
  })

  it('攻撃側も同様（攻撃側きのみも発動）', () => {
    const r = runBattleSequence([sub('attacker')], HP, HP, {
      attackerBerry: { threshold: 150, amount: 10 },
    })
    expect(single(r.steps[0].attackerHpDist)).toBe(160)
    expect(r.steps[0].substitute?.attacker.createdProb).toBeCloseTo(1)
    expect(r.steps[0].berry?.attacker.triggerProb).toBeCloseTo(1)
  })
})

describe('みがわり: 与ダメ（単発）', () => {
  it('ロール30 vs 身代わり50 → 本体HP不変・身代わり20', () => {
    const r = runBattleSequence([sub('defender'), atk([30])], HP, HP)
    const s = r.steps[1]
    expect(single(s.defenderHpDist)).toBe(150)
    expect(s.substitute?.defender.hitProb).toBeCloseTo(1)
    expect(s.substitute?.defender.minHp).toBe(20)
    expect(s.substitute?.defender.brokenProb).toBe(0)
  })

  it('ロール80 vs 身代わり50 → 身代わり破壊・あふれ分は捨てる。次の攻撃は本体へ', () => {
    const r = runBattleSequence([sub('defender'), atk([80]), atk([30])], HP, HP)
    expect(single(r.steps[1].defenderHpDist)).toBe(150)
    expect(r.steps[1].substitute?.defender.brokenProb).toBeCloseTo(1)
    expect(r.steps[1].substitute?.defender.upProb).toBe(0)
    expect(single(r.steps[2].defenderHpDist)).toBe(120)
    expect(r.steps[2].substitute?.defender.hitProb).toBe(0)
  })

  it('乱数で破壊されるかが分かれる（破壊確率と残HP範囲）', () => {
    const rolls = [40, 42, 44, 46, 48, 50, 52, 54]
    const r = runBattleSequence([sub('defender'), atk(rolls)], HP, HP)
    const st = r.steps[1].substitute!.defender
    expect(st.brokenProb).toBeCloseTo(3 / 8)
    expect(st.upProb).toBeCloseTo(5 / 8)
    expect(st.minHp).toBe(2)
    expect(st.maxHp).toBe(10)
    expect(single(r.steps[1].defenderHpDist)).toBe(150)
  })
})

describe('みがわり: 連続技', () => {
  it('[30,30,30] vs 50: 1発目→20、2発目で破壊（本体不変）、3発目が本体に30', () => {
    const r = runBattleSequence([sub('defender'), { kind: 'multiHit', hits: [[30], [30], [30]] }], HP, HP)
    const s = r.steps[1]
    expect(single(s.defenderHpDist)).toBe(120)
    expect(s.substitute?.defender.brokenProb).toBeCloseTo(1)
    expect(s.substitute?.defender.hitProb).toBeCloseTo(1)
  })

  it('変動連続技: 2発で終わると身代わりが壊れるだけ、3発以上で本体へ', () => {
    const r = runBattleSequence([sub('defender'), {
      kind: 'multiHit',
      hits: [[30], [30], [30]],
      hitCountDist: [{ hits: 2, prob: 0.5 }, { hits: 3, prob: 0.5 }],
    }], HP, HP)
    const dist = r.steps[1].defenderHpDist
    expect(dist.get(150)).toBeCloseTo(0.5)
    expect(dist.get(120)).toBeCloseTo(0.5)
  })
})

describe('みがわり: 貫通', () => {
  it('bypassSubstitute: 本体がダメージを受け、身代わりHPは不変', () => {
    const r = runBattleSequence([sub('defender'), atk([30], { bypassSubstitute: true })], HP, HP)
    const s = r.steps[1]
    expect(single(s.defenderHpDist)).toBe(120)
    expect(s.substitute?.defender.minHp).toBe(50)
    expect(s.substitute?.defender.bypassedProb).toBeCloseTo(1)
    expect(s.substitute?.defender.hitProb).toBe(0)
  })

  it('連続技の貫通は全ヒット本体へ', () => {
    const r = runBattleSequence([sub('defender'), {
      kind: 'multiHit', hits: [[30], [30]], bypassSubstitute: true,
    }], HP, HP)
    expect(single(r.steps[1].defenderHpDist)).toBe(90)
    expect(r.steps[1].substitute?.defender.maxHp).toBe(50)
  })
})

describe('みがわり: 吸収・反動・きのみ・撃破', () => {
  it('吸収は身代わりへ与えた量（dealt）基準', () => {
    const withSub = runBattleSequence([sub('defender'), atk([80], { drain: 0.5 })], HP, HP, { attackerStartHp: 100 })
    expect(single(withSub.steps[1].attackerHpDist)).toBe(125) // floor(50 × 0.5)
    const noSub = runBattleSequence([atk([80], { drain: 0.5 })], HP, HP, { attackerStartHp: 100 })
    expect(single(noSub.steps[0].attackerHpDist)).toBe(140)
  })

  it('反動も dealt 基準（反動で攻撃側が倒れることはある）', () => {
    const r = runBattleSequence([sub('defender'), atk([80], { recoil: 1 / 3 })], HP, HP)
    expect(single(r.steps[1].attackerHpDist)).toBe(200 - 17) // round(50/3)
    const faint = runBattleSequence([sub('defender'), atk([80], { recoil: 1 / 3 })], HP, HP, { attackerStartHp: 10 })
    expect(faint.attackerFaintProb).toBeCloseTo(1)
    expect(faint.defenderKoProb).toBe(0)
  })

  it('身代わりが受けた攻撃では防御側のきのみは発動せず、撃破もしない', () => {
    // 作成で 200 → 150（しきい値 140 より上）。80 が本体に当たれば発動するが、身代わりが受けるので発動しない
    const r = runBattleSequence([sub('defender'), atk([80])], HP, HP, {
      defenderBerry: { threshold: 140, amount: 30 },
    })
    expect(single(r.steps[1].defenderHpDist)).toBe(150)
    expect(r.steps[0].berry?.defender.triggerProb).toBe(0)
    expect(r.steps[1].berry?.defender.triggerProb).toBe(0)

    // 作成で 60 → 10。致死ロールも身代わりが受けるので撃破なし
    const low = runBattleSequence([sub('defender'), atk([999])], HP, HP, { defenderStartHp: 60 })
    expect(single(low.steps[1].defenderHpDist)).toBe(10)
    expect(low.defenderKoProb).toBe(0)
    expect(low.steps[1].substitute?.defender.brokenProb).toBeCloseTo(1)
  })

  it('extractDefenderDamageDistribution: 作成コストはダメージに数え、身代わりが受けた分は数えない', () => {
    const r = runBattleSequence([sub('defender'), atk([30])], 1, HP)
    const dist = extractDefenderDamageDistribution(r, HP)
    expect(dist.get(50)).toBeCloseTo(1)
  })

  it('定数ダメ・回復・痛み分け・宿り木は身代わりを無視し、身代わりは残る', () => {
    const r = runBattleSequence([
      sub('defender'),
      { kind: 'defenderConst', amount: 10 },
      { kind: 'leechSeed', direction: 'fromAttacker', amount: 10 },
      { kind: 'defenderRecover', amount: 5 },
    ], HP, HP)
    expect(single(r.steps[3].defenderHpDist)).toBe(135)
    expect(r.steps[3].substitute?.defender.maxHp).toBe(50)
  })
})

describe('みがわり: 被ダメ（攻撃側の身代わり）', () => {
  it('ロール30 → 攻撃側HP不変・身代わり20。ロール80 → 破壊', () => {
    const r = runBattleSequence([sub('attacker'), inc([30]), inc([80]), inc([30])], HP, HP)
    expect(single(r.steps[1].attackerHpDist)).toBe(150)
    expect(r.steps[1].substitute?.attacker.minHp).toBe(20)
    expect(single(r.steps[2].attackerHpDist)).toBe(150)
    expect(r.steps[2].substitute?.attacker.brokenProb).toBeCloseTo(1)
    expect(single(r.steps[3].attackerHpDist)).toBe(120)
  })

  it('貫通する被ダメは本体へ・身代わり不変、相手の吸収は dealt 基準', () => {
    const r = runBattleSequence([sub('attacker'), inc([30], { bypassSubstitute: true })], HP, HP)
    expect(single(r.steps[1].attackerHpDist)).toBe(120)
    expect(r.steps[1].substitute?.attacker.maxHp).toBe(50)
    expect(r.steps[1].substitute?.attacker.bypassedProb).toBeCloseTo(1)

    const drain = runBattleSequence([sub('attacker'), inc([80], { drain: 0.5 })], HP, HP, { defenderStartHp: 100 })
    expect(single(drain.steps[1].defenderHpDist)).toBe(125)
    expect(drain.attackerFaintProb).toBe(0)
  })

  it('身代わりがある攻撃側には致死ロールでも瀕死にならない', () => {
    const r = runBattleSequence([sub('attacker'), inc([999])], HP, HP)
    expect(r.attackerFaintProb).toBe(0)
    expect(single(r.steps[1].attackerHpDist)).toBe(150)
  })
})

describe('みがわり: 確率の整合性', () => {
  it('ko + faint + bothAlive = 1、作成 + 失敗 = ステップ前の生存質量', () => {
    const rolls = Array.from({ length: 16 }, (_, i) => 40 + i) // 40..55
    const events: SeqEvent[] = [
      atk(rolls),            // 防御側 100 → 45..60
      sub('defender'),       // 50 以下は失敗
      atk(rolls.map(r => r + 10), { recoil: 0.25 }),
      inc([60, 70, 80]),
      sub('attacker'),
      inc([40, 120]),
      { kind: 'multiHit', hits: [[20, 25], [20, 25], [20, 25]] },
    ]
    const r = runBattleSequence(events, HP, HP, {
      defenderStartHp: 100,
      defenderBerry: { threshold: 30, amount: 20, cudChew: true, harvestChance: 0.5 },
    })
    expect(totalMass(r)).toBeCloseTo(1, 10)
    const before = r.steps[0].bothAliveProb
    const st = r.steps[1].substitute!.defender
    expect(st.createdProb + st.failedProb).toBeCloseTo(before, 10)
    expect(st.createdProb).toBeGreaterThan(0)
    expect(st.failedProb).toBeGreaterThan(0)
    // upProb は両者生存質量以下
    for (const s of r.steps) {
      expect(s.substitute!.defender.upProb).toBeLessThanOrEqual(s.bothAliveProb + 1e-12)
      expect(s.substitute!.attacker.upProb).toBeLessThanOrEqual(s.bothAliveProb + 1e-12)
    }
  })

  it('HP 800 前後・両側きのみ（はんすう）・両側みがわりでも確率が保存される（キーの桁あふれなし）', () => {
    const r = runBattleSequence([
      sub('attacker'), sub('defender'),
      atk([150, 160, 170, 180, 190, 200, 210, 220]),
      inc([150, 210, 230]),
      atk([300, 320]),
      inc([400]),
    ], 800, 799, {
      attackerBerry: { threshold: 400, amount: 100, cudChew: true },
      defenderBerry: { threshold: 399, amount: 100, cudChew: true },
    })
    expect(totalMass(r)).toBeCloseTo(1, 10)
    // key の最大値の上限: 801 × 800 × 6 × 6 × 200 × 201 ≪ 2^53
    expect(801 * 800 * 6 * 6 * 200 * 201).toBeLessThan(Number.MAX_SAFE_INTEGER)
  })
})

describe('みがわりイベントなし: 従来と同一', () => {
  it('substitute 統計は undefined、bypassSubstitute フラグは結果を変えない', () => {
    const base: SeqEvent[] = [
      atk([30, 40, 50], { drain: 0.5 }),
      inc([20, 25]),
      { kind: 'multiHit', hits: [[10, 12], [10, 12]] },
      { kind: 'painSplit' },
    ]
    const flagged: SeqEvent[] = base.map(ev =>
      ev.kind === 'attack' || ev.kind === 'multiHit' || ev.kind === 'incoming'
        ? { ...ev, bypassSubstitute: true } : ev,
    )
    const opts = { defenderBerry: { threshold: 100, amount: 30 } }
    const a = runBattleSequence(base, HP, HP, opts)
    const b = runBattleSequence(flagged, HP, HP, opts)
    expect(b).toEqual(a)
    for (const s of a.steps) expect(s.substitute).toBeUndefined()
  })

  it('setupTurn と同じくターン境界になる（はんすう再回復が走る）', () => {
    const opts = { defenderStartHp: 120, defenderBerry: { threshold: 100, amount: 10, cudChew: true } }
    // 作成で 120 → 70 → オボン +10 = 80。次のターン境界（setupTurn）を経て、その次の境界ではんすう
    const r = runBattleSequence([sub('defender'), sub('defender')], HP, HP, opts)
    const viaSetup = runBattleSequence([sub('defender'), { kind: 'setupTurn', side: 'defender' }], HP, HP, opts)
    expect(r.steps[1].defenderHpDist).toEqual(viaSetup.steps[1].defenderHpDist)
    expect(r.steps[1].berry?.defender.cudProb).toBeCloseTo(1)
  })
})
