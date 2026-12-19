import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { resolveAttackBypassesSubstitute } from '@/presentation/hooks/expandAttackEvent'
import {
  useProgressionStore, hasSequenceImpact, type AttackPayload, type ProgressionEvent,
} from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { snapshotLiveState, restoreState, cloneSnapshot } from '@/presentation/store/sessionSnapshot'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { extractDefenderDamageDistribution, type SeqStepSubstituteStats } from '@/domain/calculators/BattleSequenceCalc'
import { resolveGlaiveRushDoubling } from '@/domain/calculators/GlaiveRushState'
import { computeTurnRanges, countTurns } from '@/domain/models/PassiveEffect'
import { buildAttackPayload, type BuildAttackPayloadParams } from '@/presentation/components/results/buildAttackPayload'
import {
  substituteItemTexts, substituteBadgeText, substituteEventText, formatSubstituteProb,
} from '@/presentation/components/results/substituteGhostText'
import { AutoEffectGhostRow } from '@/presentation/components/results/AutoEffectGhostRow'
import { DamageProgressionPanel } from '@/presentation/components/results/DamageProgressionPanel'
import { SequenceResultPanel } from '@/presentation/components/results/SequenceResultPanel'
import { AccumExportButton } from '@/presentation/components/results/AccumExportButton'

/** 攻撃側 HP=100 / 防御側 HP=200（身代わりコスト 25 / 50） */
const ATTACKER_BASE_HP = 25
const DEFENDER_BASE_HP = 125
const DEFENDER_MAX_HP = 200

function setupPokemon() {
  useAttackerStore.getState().setPokemon(445)
  useDefenderStore.getState().setPokemon(445)
  useAttackerStore.setState({
    baseStats: { hp: ATTACKER_BASE_HP, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
  })
  useDefenderStore.setState({
    baseStats: { hp: DEFENDER_BASE_HP, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 },
  })
  expect(calculateHP(useDefenderStore.getState().baseStats.hp, useDefenderStore.getState().sp.hp))
    .toBe(DEFENDER_MAX_HP)
}

function attackPayload(rolls: number[], extra: Partial<AttackPayload> = {}): AttackPayload {
  return {
    label: 'テスト与ダメ',
    rolls,
    rawRolls: rolls,
    usages: 1,
    minDmg: Math.min(...rolls),
    maxDmg: Math.max(...rolls),
    rawMin: Math.min(...rolls),
    rawMax: Math.max(...rolls),
    defenderMaxHp: DEFENDER_MAX_HP,
    hadMultiscale: false,
    critRolls: rolls.map(r => Math.floor(r * 1.5)),
    rawCritRolls: rolls.map(r => Math.floor(r * 1.5)),
    critMin: Math.floor(Math.min(...rolls) * 1.5),
    critMax: Math.floor(Math.max(...rolls) * 1.5),
    rawCritMin: Math.floor(Math.min(...rolls) * 1.5),
    rawCritMax: Math.floor(Math.max(...rolls) * 1.5),
    critChance: 1 / 24,
    isForcedCrit: false,
    ...extra,
  }
}

const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i)

function computeBoth() {
  const seq = renderHook(() => useBattleSequence()).result.current
  const accum = renderHook(() => useAccumulatedDamage(DEFENDER_MAX_HP)).result.current
  return { seq, accum }
}

afterEach(() => {
  cleanup()
  useProgressionStore.getState().clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
  vi.restoreAllMocks()
})

describe('みがわり: 2つのフックの一致', () => {
  it('与ダメ → みがわり(防) → 与ダメ×2 → 連続技: 累積（攻撃側HP固定パス）とシーケンスが一致', () => {
    setupPokemon()
    const s = useProgressionStore.getState()
    s.addAttack(attackPayload(range(30, 16)))
    s.addEventAfter(null, { kind: 'substitute', side: 'defender' })
    s.addAttack(attackPayload(range(20, 16), { usages: 2 }))
    s.addAttack(attackPayload(range(10, 16), {
      perHitRolls: [range(10, 16), range(10, 16), range(10, 16)],
    }))

    const { seq, accum } = computeBoth()
    // 防御側のみがわりだけなら攻守シミュレーションは表示しないが、計算は走る
    expect(seq.showSequence).toBe(false)
    expect(seq.result).not.toBeNull()
    const seqDist = extractDefenderDamageDistribution(seq.result!, DEFENDER_MAX_HP)
    expect(accum.combinedProb).toBeCloseTo(seq.result!.defenderKoProb, 12)
    expect(accum.combinedProbWithCrit).toBeCloseTo(seq.critResult!.defenderKoProb, 12)
    expect(accum.distribution.size).toBe(seqDist.size)
    for (const [k, v] of seqDist) expect(accum.distribution.get(k) ?? 0).toBeCloseTo(v, 12)
    // みがわりが反映されている: 作成コスト 50 が乗り、2回目以降の与ダメの一部は身代わりが受ける
    expect(accum.totalMin).toBeGreaterThanOrEqual(30 + 50)
  })

  it('攻撃側のみがわり + 被ダメ: 統合パス（シーケンス結果をそのまま使う）', () => {
    setupPokemon()
    useDefenderStore.setState({ moves: ['じしん', null, null, null] })
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'attacker' })
    s.addEventAfter(null, { kind: 'incoming', moveName: 'じしん', crit: false })
    s.addAttack(attackPayload(range(40, 16)))
    const { seq, accum } = computeBoth()
    expect(seq.showSequence).toBe(true)
    expect(accum.combinedProb).toBeCloseTo(seq.result!.defenderKoProb, 12)
    const st = seq.result!.steps[0].substitute!.attacker
    expect(st.createdProb).toBeCloseTo(1)
    // 攻撃側 HP 100 → 75
    expect(Array.from(seq.result!.steps[0].attackerHpDist.keys())).toEqual([75])
  })
})

describe('みがわり貫通の解決', () => {
  const baseParams: Omit<BuildAttackPayloadParams, 'moveName' | 'attackerAbility'> = {
    attackerName: 'A', isCritical: false, isParentalBond: false, isDisguiseIntact: false,
    isForcedCrit: false, hadMultiscale: false, multiHit: null, moveCritChance: 0,
    variableMultiHitDist: [], rolls: range(10, 16), rawRolls: range(10, 16),
    effectiveRolls: range(10, 16), critRollsBase: range(15, 16), rawCritRollsBase: range(15, 16),
    effectiveCritRolls: range(15, 16), activeRawResult: undefined, rawCritResult: undefined,
    defenderMaxHp: DEFENDER_MAX_HP,
  }

  it('加算時: 音技・すじがねいり・すりぬけは貫通、それ以外は非貫通、特性未指定なら未保存', () => {
    expect(buildAttackPayload({ ...baseParams, moveName: 'ハイパーボイス', attackerAbility: 'いかく' }).bypassesSubstitute).toBe(true)
    expect(buildAttackPayload({ ...baseParams, moveName: 'じしん', attackerAbility: 'すじがねいり' }).bypassesSubstitute).toBe(true)
    expect(buildAttackPayload({ ...baseParams, moveName: 'じしん', attackerAbility: 'すりぬけ' }).bypassesSubstitute).toBe(true)
    expect(buildAttackPayload({ ...baseParams, moveName: 'じしん', attackerAbility: 'いかく' }).bypassesSubstitute).toBe(false)
    expect(buildAttackPayload({ ...baseParams, moveName: 'じしん' }).bypassesSubstitute).toBeUndefined()
  })

  it('旧データ（bypassesSubstitute なし）は moveName の音技フラグで判定', () => {
    expect(resolveAttackBypassesSubstitute({ moveName: 'ハイパーボイス' })).toBe(true)
    expect(resolveAttackBypassesSubstitute({ moveName: 'じしん' })).toBe(false)
    expect(resolveAttackBypassesSubstitute({})).toBe(false)
    expect(resolveAttackBypassesSubstitute({ moveName: 'ハイパーボイス', bypassesSubstitute: false })).toBe(false)
  })

  it('時系列: 旧データの音技は身代わりを無視して本体へ、保存済み貫通フラグも同様', () => {
    setupPokemon()
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'defender' })
    s.addAttack(attackPayload([30], { moveName: 'ハイパーボイス' }))
    s.addAttack(attackPayload([20], { moveName: 'じしん', bypassesSubstitute: true }))
    s.addAttack(attackPayload([10], { moveName: 'じしん' }))
    const seq = renderHook(() => useBattleSequence()).result.current
    const steps = seq.result!.steps
    expect(Array.from(steps[1].defenderHpDist.keys())).toEqual([120])
    expect(Array.from(steps[2].defenderHpDist.keys())).toEqual([100])
    expect(Array.from(steps[3].defenderHpDist.keys())).toEqual([100])
    expect(steps[3].substitute!.defender.minHp).toBe(40)
    // 貫通行（理由つき）と、身代わりが受けた行
    const attackIds = useProgressionStore.getState().events.filter(e => e.kind === 'attack').map(e => e.id)
    expect(seq.substituteRowsByEventId[attackIds[0]][0].bypassReason).toBe('音技')
    expect(seq.substituteRowsByEventId[attackIds[2]][0].stats.hitProb).toBeCloseTo(1)
  })

  it('被ダメ: 防御側の実効特性 すりぬけ なら攻撃側の身代わりを貫通', () => {
    setupPokemon()
    useDefenderStore.setState({ moves: ['じしん', null, null, null], effectiveAbility: 'すりぬけ' })
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'attacker' })
    s.addEventAfter(null, { kind: 'incoming', moveName: 'じしん', crit: false })
    const seq = renderHook(() => useBattleSequence()).result.current
    const st = seq.result!.steps[1].substitute!.attacker
    expect(st.bypassedProb).toBeCloseTo(1)
    expect(st.maxHp).toBe(25)
    const incomingId = useProgressionStore.getState().events[1].id
    expect(seq.substituteRowsByEventId[incomingId][0].bypassReason).toBe('すりぬけ')
  })
})

describe('みがわりイベントの扱い', () => {
  const ev = (kind: string, extra: Record<string, unknown> = {}) => ({ id: kind + Math.random(), kind, ...extra })

  it('みがわりはその側の きょけんとつげき 状態を終了させる', () => {
    const atkGlaive = ev('attack', { moveName: 'きょけんとつげき' })
    const sub = ev('substitute', { side: 'attacker' })
    const inc = ev('incoming', { moveName: 'じしん' })
    const scales = resolveGlaiveRushDoubling([atkGlaive, sub, inc])
    expect(scales.get(inc.id)?.doubled).toBe(false)
    // 防御側のみがわりは攻撃側の状態を終わらせない
    const subD = ev('substitute', { side: 'defender' })
    const scales2 = resolveGlaiveRushDoubling([atkGlaive, subD, inc])
    expect(scales2.get(inc.id)?.doubled).toBe(true)
  })

  it('みがわりは setupTurn と同じく1ターンを開始する', () => {
    const events = [ev('attack', { usages: 1 }), ev('substitute', { side: 'defender' }), ev('defenderConst')]
    const ranges = computeTurnRanges(events)
    expect(ranges[1]).toMatchObject({ startTurn: 2, endTurn: 2, startsTurn: true })
    expect(countTurns(events)).toBe(2)
  })

  it('hasSequenceImpact: 攻撃側のみがわりは true、防御側のみは false', () => {
    const base = { attackerStartHp: null, passiveEffects: [] }
    expect(hasSequenceImpact({ ...base, events: [{ id: 'a', kind: 'substitute', side: 'attacker' }] })).toBe(true)
    expect(hasSequenceImpact({ ...base, events: [{ id: 'd', kind: 'substitute', side: 'defender' }] })).toBe(false)
  })

  it('スナップショットの往復でイベントが保たれ、未知の種別は取り除かれる', () => {
    setupPokemon()
    useProgressionStore.getState().addEventAfter(null, { kind: 'substitute', side: 'attacker' })
    const snap = cloneSnapshot(snapshotLiveState())
    snap.progression.events.push({ id: 'x', kind: 'futureKind' } as unknown as ProgressionEvent)
    useProgressionStore.getState().clear()
    restoreState(snap)
    const events = useProgressionStore.getState().events
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: 'substitute', side: 'attacker' })
  })
})

describe('みがわりの表示', () => {
  const stats = (patch: Partial<SeqStepSubstituteStats>): SeqStepSubstituteStats => ({
    upProb: 0, minHp: null, maxHp: null, createdProb: 0, failedProb: 0, failedExistingProb: 0,
    brokenProb: 0, hitProb: 0, bypassedProb: 0, ...patch,
  })

  it('テキスト: 作成/失敗・受けた・貫通', () => {
    expect(substituteEventText(200)).toBe('HP −50（最大HPの1/4）→ 身代わりHP 50')
    expect(substituteItemTexts({ side: 'defender', stats: stats({ createdProb: 1, upProb: 1, minHp: 50, maxHp: 50 }) }))
      .toEqual(['🛡 みがわり（防御側）: 作成 100%'])
    expect(substituteItemTexts({ side: 'defender', stats: stats({ createdProb: 0.625, failedProb: 0.375 }) }))
      .toEqual(['🛡 みがわり（防御側）: 作成 62.5% · 失敗 37.5%（HP不足）'])
    expect(substituteItemTexts({ side: 'attacker', stats: stats({ failedProb: 1, failedExistingProb: 1 }) }))
      .toEqual(['🛡 みがわり（攻撃側）: 失敗 100%（既に身代わり）'])
    expect(substituteItemTexts({
      side: 'defender', stats: stats({ hitProb: 1, upProb: 0.375, minHp: 3, maxHp: 18, brokenProb: 0.625 }),
    })).toEqual(['🛡 みがわり（防御側）が受けた ─ 残HP 3〜18 / 破壊 62.5%'])
    expect(substituteItemTexts({ side: 'defender', stats: stats({ bypassedProb: 1, upProb: 1 }), bypassReason: 'すじがねいり' }))
      .toEqual(['🛡 みがわり貫通（すじがねいり）'])
    expect(substituteItemTexts({ side: 'defender', stats: stats({ bypassedProb: 0.4 }), bypassReason: '音技' }))
      .toEqual(['🛡 みがわり貫通（音技） ─ 身代わりあり 40.0%'])
    expect(formatSubstituteProb(0.9999)).toBe('100%')
  })

  it('バッジ: 破壊 > 残HP > 失敗 の優先、出来事が無ければ null', () => {
    expect(substituteBadgeText(stats({ hitProb: 1, brokenProb: 0.625, upProb: 0.375, minHp: 3, maxHp: 18 }), 'defender'))
      .toBe('🛡防 破壊63%')
    expect(substituteBadgeText(stats({ hitProb: 1, upProb: 1, minHp: 3, maxHp: 18 }), 'defender')).toBe('🛡防 残3〜18')
    expect(substituteBadgeText(stats({ createdProb: 1, upProb: 1, minHp: 25, maxHp: 25 }), 'attacker')).toBe('🛡攻 残25')
    expect(substituteBadgeText(stats({ failedProb: 1 }), 'defender')).toBe('🛡防 失敗100%')
    expect(substituteBadgeText(stats({ upProb: 1, minHp: 50, maxHp: 50 }), 'defender')).toBeNull()
  })

  it('ゴースト行: 項目が無ければ何も描画しない', () => {
    const { container } = render(<AutoEffectGhostRow passiveItems={[]} berryItems={[]} substituteItems={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('DamageProgressionPanel: みがわり行（静的な数値・不発条件）と自動行を描画し、＋その他メニューから挿入できる', () => {
    setupPokemon()
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'defender' })
    s.addAttack(attackPayload([30]))
    render(<DamageProgressionPanel defenderMaxHp={DEFENDER_MAX_HP} />)
    expect(screen.getByText('🛡 みがわり（防御側）')).toBeTruthy()
    expect(screen.getByText('HP −50（最大HPの1/4）→ 身代わりHP 50')).toBeTruthy()
    expect(screen.getByText('T1')).toBeTruthy()
    expect(screen.getByText(/HP1\/4以下・既に身代わりありは不発/)).toBeTruthy()
    expect(screen.getByText('🛡 みがわり（防御側）: 作成 100%')).toBeTruthy()
    expect(screen.getByText('🛡 みがわり（防御側）が受けた ─ 残HP 20')).toBeTruthy()

    // クイック追加の「＋その他」（末尾追加）から攻撃側みがわり
    fireEvent.click(screen.getByRole('button', { name: /＋その他/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: '＋みがわり（攻撃側）' }))
    const events = useProgressionStore.getState().events
    expect(events[events.length - 1]).toMatchObject({ kind: 'substitute', side: 'attacker' })
  })

  it('SequenceResultPanel: ステップ行にバッジ', () => {
    setupPokemon()
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'attacker' })
    const seq = renderHook(() => useBattleSequence()).result.current
    render(<SequenceResultPanel seqResult={seq.result} attackerName="A" defenderName="D" />)
    expect(screen.getByText('🛡攻 残25')).toBeTruthy()
  })

  it('テキスト出力にみがわり行とゴースト行が入る', async () => {
    setupPokemon()
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const s = useProgressionStore.getState()
    s.addEventAfter(null, { kind: 'substitute', side: 'defender' })
    s.addAttack(attackPayload([30]))
    render(<AccumExportButton />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '累積コピー' }))
    })
    const text = writeText.mock.calls[0][0]
    expect(text).toContain('みがわり（防御側）: HP −50（最大HPの1/4）→ 身代わりHP 50')
    expect(text).toContain('🛡 みがわり（防御側）: 作成 100%')
    expect(text).toContain('🛡 みがわり（防御側）が受けた ─ 残HP 20')
  })
})
