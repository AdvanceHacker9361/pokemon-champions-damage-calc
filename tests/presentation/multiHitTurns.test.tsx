import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { useProgressionStore, type ProgressionEvent } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { migrateProgressionSnapshot } from '@/presentation/store/sessionSnapshot'
import { buildAttackPayload } from '@/presentation/components/results/buildAttackPayload'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'

const store = useProgressionStore.getState()
const rolls = [10]

function payload(moveName: string, hits: number) {
  return buildAttackPayload({
    moveName, attackerName: 'テスト', multiHit: MoveRepository.findByName(moveName)!.multiHit,
    isCritical: false, isParentalBond: false, isDisguiseIntact: false, isForcedCrit: false,
    hadMultiscale: false, moveCritChance: 1 / 24, variableMultiHitDist: getVariableMultiHitDist('スキルリンク', null),
    rolls, rawRolls: rolls, critRollsBase: rolls, rawCritRollsBase: rolls,
    effectiveRolls: [10 * hits], effectiveCritRolls: [10 * hits],
    perHitRolls: Array.from({ length: hits }, () => rolls),
    activeRawResult: undefined, rawCritResult: undefined, defenderMaxHp: 200,
  })
}

beforeEach(() => {
  for (const side of [useAttackerStore, useDefenderStore]) {
    side.getState().setPokemon(445)
    side.setState({
      baseStats: { hp: 125, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
      effectiveAbility: 'なし', types: ['ノーマル'],
    })
  }
})
afterEach(() => {
  cleanup()
  store.clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
})

describe('1使用内のヒットとターン境界', () => {
  it.each([
    ['ドラゴンアロー', 2], ['ダブルウイング', 2], ['すいりゅうれんだ', 3],
    ['トリプルアクセル', 3], ['タネマシンガン', 5],
  ] as const)('%s は2使用で2ターン。はんすう・毎ターン回復・珠は各使用後に判定', (name, count) => {
    store.setDefenderStartHp(105)
    store.setBerry('defender', { amount: 30, thresholdPct: 50, cudChew: true })
    store.addAttack(payload(name, count))
    const [ev] = useProgressionStore.getState().events
    expect(ev).toMatchObject({ usages: 1, label: expect.stringContaining(`(${count}発)`) })
    store.setAttackUsages(ev.id, 2)
    // 防御側のみの累積でも同じく、最初の使用中に食べた実を次の使用の終了時に再発動。
    const acc = renderHook(() => useAccumulatedDamage(200))
    expect(acc.result.current.totalMin).toBe(200 - (105 - count * 20 + 60))
    acc.unmount()
    useAttackerStore.getState().setItem('いのちのたま')
    useDefenderStore.getState().setItem('たべのこし')
    const seq = renderHook(() => useBattleSequence()).result.current
    expect(seq.passiveSchedule.totalTurns).toBe(2)
    for (const run of [seq.result!, seq.critResult!]) {
      expect(run.steps).toHaveLength(6)
      expect(run.steps.map(s => s.berry?.defender.cudProb)).toEqual([0, 0, 0, 1, 0, 0])
      expect([...run.steps[5].attackerHpDist.keys()]).toEqual([160])
      expect([...run.steps[5].defenderHpDist.keys()]).toEqual([105 - count * 20 + 60 + 24])
    }
  })

  // 攻防実数値は同値、タイプ一致・相性補正なし。1発のダメージ幅から残HPを検証。
  it.each([
    ['ドラゴンアロー', 2, 20 * 2, 24 * 2], ['ダブルウイング', 2, 16 * 2, 19 * 2],
    ['すいりゅうれんだ', 3, 16 * 3, 19 * 3], ['トリプルアクセル', 3, 8 + 16 + 23, 10 + 19 + 28],
    ['タネマシンガン', 5, 11 * 5, 13 * 5],
  ] as const)('被ダメ %s も全弾を1イベントで処理し、途中できのみを発動する', (moveName, n, min, max) => {
    useDefenderStore.setState({ effectiveAbility: 'スキルリンク' })
    store.setAttackerStartHp(101)
    store.setBerry('attacker', { amount: 50, thresholdPct: 50, cudChew: true })
    store.addEventAfter(null, { kind: 'incoming', moveName, crit: false })
    const seq = renderHook(() => useBattleSequence()).result.current
    expect(seq.passiveSchedule.totalTurns).toBe(0)
    const steps = seq.result!.steps
    expect(steps).toHaveLength(1)
    expect(steps[0].label).toContain(`（${n}発）`)
    expect(steps[0].berry?.attacker.triggerProb).toBeCloseTo(1)
    expect(steps[0].berry?.attacker.cudProb).toBe(0)
    const hp = [...steps[0].attackerHpDist.keys()]
    expect(Math.min(...hp)).toBe(101 + 50 - max)
    expect(Math.max(...hp)).toBe(101 + 50 - min)
  })

  it('通常のタネマシンガンは発数別に分岐し、すべての分岐で珠の反動は1回', () => {
    useDefenderStore.getState().setItem('いのちのたま')
    store.addEventAfter(null, { kind: 'incoming', moveName: 'タネマシンガン', crit: false })
    const steps = renderHook(() => useBattleSequence()).result.current.result!.steps
    expect(steps).toHaveLength(2)
    expect(steps[0].label).toContain('（2〜5発）')
    // 珠込みの1発は14〜17。2発・3発・4発・5発の合計範囲は重ならない。
    for (const { hits, prob } of getVariableMultiHitDist('', null)) {
      let mass = 0
      for (const [hp, p] of steps[0].attackerHpDist) {
        if (200 - hp >= hits * 14 && 200 - hp <= hits * 17) mass += p
      }
      expect(mass).toBeCloseTo(prob)
    }
    expect([...steps[1].defenderHpDist.keys()]).toEqual([180])
  })
})

describe('旧固定連続技の移行', () => {
  const old = {
    ...payload('ドラゴンアロー', 2), id: 'a', kind: 'attack' as const,
    label: 'テスト の ドラゴンアロー', usages: 4, perHitRolls: undefined,
    rolls: [5], rawRolls: [10], critRolls: [8], rawCritRolls: [15], hadMultiscale: true,
  }
  function migrate(events: ProgressionEvent[]) {
    return migrateProgressionSnapshot({ events, passiveEffects: [], attackerStartHp: null, defenderStartHp: null }).events
  }

  it('旧ヒット数から使用回数と各ヒットを復元し、再移行でも維持する', () => {
    const events = migrate([old])
    expect(events[0]).toMatchObject({
      usages: 2, perHitRolls: [[5], [10]], perHitCritRolls: [[8], [15]],
      rolls: [15], rawRolls: [20], critRolls: [23], rawCritRolls: [30],
    })
    expect(migrate(events)).toEqual(events)
  })

  it('端数・合算済み・新形式の複数使用を変換しない', () => {
    const events = [
      { ...old, usages: 3 }, { ...old, label: old.label + '+ばけのかわ' },
      { ...old, perHitRolls: [[5], [10]] },
    ]
    expect(migrate(events)).toEqual(events)
  })
})
