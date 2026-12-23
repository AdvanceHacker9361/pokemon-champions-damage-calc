import { afterEach, describe, expect, it } from 'vitest'
import {
  migrateProgressionSnapshot, cloneSnapshot, clonePokemonSnapshot, snapshotLiveState, restoreState,
  type ProgressionSnapshot, type PokemonSnapshot,
} from '@/presentation/store/sessionSnapshot'
import { useProgressionStore, type ProgressionEvent } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useAttackerTabsStore, useDefenderTabsStore } from '@/presentation/store/pokemonTabsStore'
import { buildAttackPayload } from '@/presentation/components/results/buildAttackPayload'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'

const rolls = [10]

function oldFixedAttack(): ProgressionEvent {
  const p = buildAttackPayload({
    moveName: 'ドラゴンアロー', attackerName: 'テスト', multiHit: MoveRepository.findByName('ドラゴンアロー')!.multiHit,
    isCritical: false, isParentalBond: false, isDisguiseIntact: false, isForcedCrit: false,
    hadMultiscale: false, moveCritChance: 1 / 24, variableMultiHitDist: getVariableMultiHitDist('スキルリンク', null),
    rolls, rawRolls: rolls, critRollsBase: rolls, rawCritRollsBase: rolls,
    effectiveRolls: [20], effectiveCritRolls: [20],
    perHitRolls: [rolls, rolls],
    activeRawResult: undefined, rawCritResult: undefined, defenderMaxHp: 200,
  })
  return {
    ...p, id: 'a', kind: 'attack', label: 'テスト の ドラゴンアロー', usages: 4, perHitRolls: undefined,
    rolls: [5], rawRolls: [10], critRolls: [8], rawCritRolls: [15],
  } as ProgressionEvent
}

function base(partial: Partial<ProgressionSnapshot>): ProgressionSnapshot {
  return { events: [], attackerStartHp: null, defenderStartHp: null, ...partial }
}

afterEach(() => {
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
})

describe('移行の適用順（旧固定ヒット → きのみ → 常時効果）', () => {
  it('3 種の旧形式が 1 回の移行で全て適用される', () => {
    const m = migrateProgressionSnapshot(base({
      events: [oldFixedAttack(), { kind: 'leechSeed', id: 'l', direction: 'fromAttacker' } as ProgressionEvent],
      constDmg: 7, constRecBerry: 30, constRecBerryThresholdPct: 25, berryCudChew: true, berryHarvestChance: 0.5,
    }))
    const attack = m.events.find(e => e.kind === 'attack')
    expect(attack).toMatchObject({ usages: 2, label: 'テスト の ドラゴンアロー(2発)' })
    expect(m.events.some(e => e.kind === 'leechSeed')).toBe(false)
    expect(m.defenderBerry).toMatchObject({ amount: 30, thresholdPct: 25, cudChew: true, harvestChance: 0.5 })
    expect(m.attackerBerry).toBeDefined()
    expect(m.constRecBerry).toBe(0)
    expect(m.constRecBerryThresholdPct).toBe(50)
    expect(m.passiveEffects?.map(e => e.label)).toEqual(['定数ダメ（移行）', 'やどりぎ（移行）'])
    expect(m.constDmg).toBe(0)
  })

  it('passiveEffects が定義済みなら常時効果の移行のみ省略し、旧固定ヒット・きのみは移行する', () => {
    const m = migrateProgressionSnapshot(base({
      events: [oldFixedAttack(), { kind: 'leechSeed', id: 'l', direction: 'fromAttacker' } as ProgressionEvent],
      passiveEffects: [], constDmg: 9, constRecBerry: 12,
    }))
    expect(m.passiveEffects).toEqual([])
    expect(m.constDmg).toBe(9)
    expect(m.events.find(e => e.kind === 'attack')).toMatchObject({ usages: 2 })
    expect(m.events.some(e => e.kind === 'leechSeed')).toBe(true)
    expect(m.defenderBerry?.amount).toBe(12)
  })
})

describe('欠損値の既定値', () => {
  it('旧きのみ欠損: しきい値 50 / はんすう false / しゅうかく 0、攻撃側は既定', () => {
    const m = migrateProgressionSnapshot(base({ passiveEffects: [] }))
    expect(m.defenderBerry).toMatchObject({ amount: 0, thresholdPct: 50, cudChew: false, harvestChance: 0 })
    expect(m.attackerBerry).toMatchObject({ amount: 0 })
  })

  it('旧ポケモンスナップショット: 欠損フラグは false / 0、もらいびは導出', () => {
    const live = clonePokemonSnapshot(useAttackerStore.getState())
    const old = { ...live } as Partial<PokemonSnapshot>
    delete old.roostActive
    delete old.burnedUp
    delete old.doubleShocked
    delete old.battleBondTriggered
    delete old.battleBondApplied
    delete old.flashFireBoosted
    const c = clonePokemonSnapshot({ ...old, effectiveAbility: 'もらいび', abilityActivated: true } as PokemonSnapshot)
    expect(c).toMatchObject({
      roostActive: false, burnedUp: false, doubleShocked: false, battleBondTriggered: false,
      battleBondApplied: { atk: 0, spa: 0, spe: 0 }, flashFireBoosted: true,
    })
    expect(clonePokemonSnapshot({ ...old, effectiveAbility: 'もらいび', abilityActivated: false } as PokemonSnapshot).flashFireBoosted).toBe(false)
  })

  it('旧 rearmBerry は防御側、不正な substitute は防御側、未知種別は除去', () => {
    const c = cloneSnapshot({
      ...snapshotLiveState(),
      progression: base({
        events: [
          { kind: 'rearmBerry', id: 'r' } as ProgressionEvent,
          { kind: 'substitute', id: 's', side: 'x' } as unknown as ProgressionEvent,
          { kind: 'future', id: 'f' } as unknown as ProgressionEvent,
        ],
      }),
    })
    expect(c.progression.events).toEqual([
      { kind: 'rearmBerry', id: 'r', side: 'defender' },
      { kind: 'substitute', id: 's', side: 'defender' },
    ])
  })

  it('旧旧フィールドは存在するときだけ複製される', () => {
    const snap = snapshotLiveState()
    expect('constDmg' in cloneSnapshot({ ...snap, progression: base({}) }).progression).toBe(false)
    expect(cloneSnapshot({ ...snap, progression: base({ constDmg: 0 }) }).progression.constDmg).toBe(0)
  })
})

describe('復元後のタブ間独立性', () => {
  it('復元した状態を変更しても元スナップショット・別タブは変わらない', () => {
    useProgressionStore.getState().clear()
    const snap = snapshotLiveState()
    snap.progression.defenderStartHp = 100
    snap.attacker.sp = { ...snap.attacker.sp, hp: 5 }
    const before = JSON.stringify(snap)
    restoreState(snap)

    useAttackerStore.setState({ sp: { ...useAttackerStore.getState().sp, hp: 31 } })
    useProgressionStore.setState({ defenderStartHp: 1 })
    expect(JSON.stringify(snap)).toBe(before)

    const tab = useAttackerTabsStore.getState().tabs[0]
    expect(tab.snapshot.sp).not.toBe(useAttackerStore.getState().sp)
    expect(tab.snapshot.sp.hp).toBe(5)
    expect(useDefenderTabsStore.getState().tabs.length).toBeGreaterThanOrEqual(1)
  })

  it('タブ側スナップショットとライブストアは参照を共有しない', () => {
    const snap = snapshotLiveState()
    expect(snap.attacker.sp).not.toBe(useAttackerStore.getState().sp)
    expect(snap.attacker.moves).not.toBe(useAttackerStore.getState().moves)
    const restored = cloneSnapshot(snap)
    expect(restored.attacker.baseStats).not.toBe(snap.attacker.baseStats)
  })
})

it('旧標準分布を実際のセッション復元で移行し、特殊分布を維持する', () => {
  const oldDist = [2, 3, 4, 5].map(hits => ({ hits, prob: hits <= 3 ? 1 / 3 : 1 / 6 }))
  const distributions = [oldDist, getVariableMultiHitDist('スキルリンク', null), getVariableMultiHitDist('', 'いかさまダイス')]
  const events = distributions.map((variableHitDist, i) => ({
    ...oldFixedAttack(), id: String(i), moveName: 'スケイルショット', variableHitDist,
  }))
  const snap = snapshotLiveState()
  restoreState({ ...snap, progression: { ...snap.progression, events } })
  const restored = useProgressionStore.getState().events
  expect(restored).toEqual(events.map((ev, i) => ({
    ...ev, variableHitDist: i === 0 ? getVariableMultiHitDist('', null) : distributions[i],
  })))
  const migrated = migrateProgressionSnapshot({ ...snap.progression, events: restored })
  expect(migrated.events).toEqual(restored)
  useProgressionStore.getState().clear()
})
