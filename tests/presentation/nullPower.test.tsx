import { afterEach, beforeEach, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useAttackerStore as A, useDefenderStore as D } from '@/presentation/store/pokemonStore'
import { useFieldStore as F } from '@/presentation/store/fieldStore'
import { useProgressionStore as P } from '@/presentation/store/progressionStore'
import { useSessionStore as S } from '@/presentation/store/sessionStore'
import { swapStores } from '@/presentation/store/swapStores'
import { normalizeBuildSnapshot } from '@/presentation/store/buildLibraryStore'
import { restoreState, snapshotLiveState } from '@/presentation/store/sessionSnapshot'
import { DamageResultRow } from '@/presentation/components/results/DamageResultRow'
import { DamageProgressionPanel } from '@/presentation/components/results/DamageProgressionPanel'
import { AbilityConditionSection } from '@/presentation/components/pokemon/panel/AbilityConditionSection'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { computeTurnRanges } from '@/domain/models/PassiveEffect'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { emptyMoveInput } from '@/domain/models/MoveInput'

beforeEach(() => {
  for (const store of [A, D]) {
    store.getState().setPokemon(445)
    store.getState().setAbility('なし')
    store.setState({ types: ['みず'] })
  }
})
afterEach(() => {
  cleanup()
  A.getState().reset()
  D.getState().reset()
  P.getState().clear()
  F.setState(createDefaultBattleField())
  S.setState({ tabs: [], activeTabId: null })
})

function row(name: string) {
  A.getState().setMove(0, name)
  return calculateMoveResults({ attacker: A.getState(), defender: D.getState(), field: F.getState(),
    attackerStartHp: P.getState().attackerStartHp, defenderStartHp: P.getState().defenderStartHp })[0]
}
function add(name: string) {
  const view = render(<DamageResultRow {...row(name)} />)
  fireEvent.click(screen.getByText('+ 加算'))
  view.unmount()
}
function incoming(moveName: string) {
  D.getState().setMove(0, moveName)
  P.getState().addEventAfter(null, { kind: 'incoming', moveName, crit: false })
}

it.each(['いかりのまえば', 'いのちがけ', 'カウンター', 'がむしゃら', 'じわれ', 'ぜったいれいど',
  'ちきゅうなげ', 'つのドリル', 'ナイトヘッド', 'なげつける', 'はきだす', 'ハサミギロチン',
  'ふくろだたき', 'プレゼント', 'ほうふく', 'ミラーコート', 'メタルバースト'])('%s の結果行は無効扱いしない', name => {
  A.getState().setAbility('おやこあい')
  const r = row(name)
  render(<DamageResultRow {...r} />)
  expect(screen.queryByText('効果がない')).toBeNull()
  if (r.result.damageRule) {
    expect(screen.queryByText('急所')).toBeNull()
    expect(screen.queryByText(/おやこあい/)).toBeNull()
  }
  if (r.outcome?.kind === 'ohko') {
    expect(screen.getByText('命中時 確定1発')).toBeTruthy()
    expect(screen.getByText(/命中率込み/)).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
  }
  if (r.outcome?.kind === 'needsInput') expect(screen.getByText('入力待ち')).toBeTruthy()
  if (r.outcome?.kind === 'failed') expect(screen.getByText('失敗')).toBeTruthy()
  expect(!!screen.queryByText('+ 加算')).toBe(name !== 'なげつける')
})

it.each([
  ['じしん', 'カウンター', 2], ['なみのり', 'カウンター', 0],
  ['じしん', 'ミラーコート', 0], ['なみのり', 'ミラーコート', 2],
  ['じしん', 'メタルバースト', 1.5], ['なみのり', 'メタルバースト', 1.5],
  ['じしん', 'ほうふく', 1.5],
] as const)('%s → %s は同じターン、分類と乱数別の対応を維持', (name, reflect, factor) => {
  incoming(name)
  add(reflect)
  expect(computeTurnRanges(P.getState().events).map(t => t.startTurn)).toEqual([1, 1])
  const { result } = renderHook(() => ({ seq: useBattleSequence(), accum: useAccumulatedDamage(183) }))
  const seq = result.current.seq.result!
  const hits = [...seq.steps[0].attackerHpDist.keys()].map(hp => Math.floor((183 - hp) * factor))
  expect(seq.steps[1].ruleDamage).toEqual({ min: Math.min(...hits), max: Math.max(...hits), failedProb: factor ? 0 : 1 })
  expect(result.current.accum.combinedProb).toBe(seq.defenderKoProb)
  expect(result.current.accum.combinedProbWithCrit).toBe(result.current.seq.critResult!.defenderKoProb)
})

it('被ダメ側でも最後の1発を自動参照し、手動上書きと解除ができる', () => {
  add('ダブルアタック')
  incoming('メタルバースト')
  const { result } = renderHook(useBattleSequence)
  const attack = P.getState().events[0]
  if (attack.kind !== 'attack') throw Error()
  expect(result.current.result?.steps[1].ruleDamage?.min).toBe(Math.floor(attack.perHitRolls![1][0] * 1.5))
  render(<DamageProgressionPanel defenderMaxHp={183} />)
  fireEvent.click(screen.getByText('手動で入力'))
  const input = screen.getByLabelText('受けたダメージ（手動）')
  expect(document.activeElement).toBe(input)
  fireEvent.change(input, { target: { value: '51' } })
  expect(result.current.result?.steps[1].ruleDamage?.min).toBe(76)
  fireEvent.click(screen.getByText('自動に戻す'))
  expect(result.current.result?.steps[1].ruleDamage?.min).not.toBe(76)
})

it('単発の入力を手動値として引き継ぎ、自動に戻した後は参照元を先頭に挿入可能', () => {
  A.getState().setMove(0, 'カウンター')
  A.getState().setMoveInput(0, { receivedDamage: 55 })
  const [r] = calculateMoveResults({ attacker: A.getState(), defender: D.getState(), field: F.getState() })
  render(<DamageResultRow {...r} />)
  fireEvent.click(screen.getByText('+ 加算'))
  const { result } = renderHook(useBattleSequence)
  expect(result.current.result?.steps[0].ruleDamage?.max).toBe(110)
  render(<DamageProgressionPanel defenderMaxHp={183} />)
  fireEvent.click(screen.getByText('自動に戻す'))
  expect(result.current.result?.steps[0].ruleDamage?.max).toBe(0)
  fireEvent.click(screen.getByText('被ダメを前に追加'))
  expect(P.getState().events[0].kind).toBe('incoming')
})

it('一撃必殺の独立2回で両フックとも51%', () => {
  add('じわれ')
  P.getState().setAttackUsages(P.getState().events[0].id, 2)
  expect(renderHook(useBattleSequence).result.current.result?.defenderKoProb).toBeCloseTo(0.51)
  expect(renderHook(() => useAccumulatedDamage(183)).result.current.combinedProbWithCrit).toBeCloseTo(0.51)
})

it('開始HPと任意入力を分離し、加算後は時点HPを使う', () => {
  P.getState().setDefenderStartHp(121)
  expect(row('いかりのまえば').result.max).toBe(60)
  render(<MoveSlots {...A.getState()} side="attacker" />)
  const input = screen.getByLabelText('技1 いかりのまえば 相手の現在HP')
  expect(input.getAttribute('placeholder')).toBe('自動 121')
  fireEvent.change(input, { target: { value: '999' } })
  fireEvent.blur(input)
  expect((input as HTMLInputElement).value).toBe('183')
  const [r] = calculateMoveResults({ attacker: A.getState(), defender: D.getState(), field: F.getState() })
  expect(r.result.max).toBe(91)
  render(<DamageResultRow {...r} />)
  fireEvent.click(screen.getByText('+ 加算'))
  expect(renderHook(useBattleSequence).result.current.result?.steps[0].ruleDamage?.min).toBe(60)
})

it('特性の条件表示・初期値と実効すばやさ・物理攻撃', () => {
  const physical = row('じしん').result.max
  const foul = row('イカサマ').result.max
  const view = render(<AbilityConditionSection store={A.getState()} label="攻撃側" />)
  expect(screen.queryByRole('button')).toBeNull()
  A.getState().setAbility('スロースタート')
  view.rerender(<AbilityConditionSection store={A.getState()} label="攻撃側" />)
  expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true')
  expect(row('じしん').result.max).toBeCloseTo(physical / 2, -1)
  expect(row('イカサマ').result.max).toBe(foul)
  expect(row('ジャイロボール').result.basePower).toBe(51)
  A.getState().setAbility('かるわざ')
  view.rerender(<AbilityConditionSection store={A.getState()} label="防御側" />)
  expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('false')
  A.getState().setAbilityActivated(true)
  expect(row('エレキボール').result.basePower).toBe(80)
  F.getState().setAttackerTailwind(true)
  expect(row('エレキボール').result.basePower).toBe(150)
  F.getState().setDefenderTailwind(true)
  expect(row('エレキボール').result.basePower).toBe(80)
})

it('防御側のおいかぜは被ダメの使用者に効く', () => {
  incoming('エレキボール')
  const { result } = renderHook(useBattleSequence)
  const hp = () => Math.min(...result.current.result!.steps[0].attackerHpDist.keys())
  const initial = hp()
  act(() => F.getState().setDefenderTailwind(true))
  expect(hp()).toBeLessThan(initial)
  act(() => F.getState().setAttackerTailwind(true))
  expect(hp()).toBe(initial)
})

it('入力・おいかぜのタブ複製、切替、交代、個体登録、リセット、旧形式復元', () => {
  A.getState().setMove(0, 'ふくろだたき')
  A.getState().setMoveInput(0, { allyBaseAtks: [120] })
  F.getState().setAttackerTailwind(true)
  const snap = snapshotLiveState()
  expect(snap.attacker.moveInputs[0].allyBaseAtks).not.toBe(A.getState().moveInputs[0].allyBaseAtks)
  expect(normalizeBuildSnapshot(snap.attacker).moveInputs[0]).toEqual(emptyMoveInput())
  S.getState().initFirstTab()
  const id = S.getState().activeTabId!
  S.getState().duplicateTab(id)
  A.getState().setMove(0, null)
  expect(A.getState().moveInputs[0]).toEqual(emptyMoveInput())
  F.getState().setAttackerTailwind(false)
  S.getState().switchTab(id)
  swapStores()
  expect(D.getState().moveInputs[0].allyBaseAtks).toEqual([120])
  expect(F.getState().isDefenderTailwind).toBe(true)
  expect(F.getState().isAttackerTailwind).toBe(false)
  D.getState().reset()
  expect(D.getState().moveInputs[0]).toEqual(emptyMoveInput())
  Reflect.deleteProperty(snap.attacker, 'moveInputs')
  delete snap.field.isDefenderTailwind
  restoreState(snap)
  expect(A.getState().moveInputs[0]).toEqual(emptyMoveInput())
  expect(F.getState().isDefenderTailwind).toBe(false)
})

it('反射の参照元から反射技までターン末効果が割り込まない', () => {
  add('ちきゅうなげ')
  incoming('じしん')
  add('カウンター')
  P.getState().addPassiveEffect({
    side: 'attacker', kind: 'damage', amount: { type: 'fixed', value: 1 },
    timing: 'turnEnd', count: 'all', startTurn: 1, order: 1, label: 'ターン末',
  })
  const { result } = renderHook(useBattleSequence)
  const steps = result.current.result!.steps
  expect(steps.map(s => s.label)).toEqual([
    expect.stringContaining('ちきゅうなげ'), expect.stringContaining('ターン末'), expect.stringContaining('じしん'),
    expect.stringContaining('カウンター'), expect.stringContaining('ターン末'),
  ])
})

it('被ダメ側の反射量も直前の攻撃の急所・乱数ごとに対応する', () => {
  add('じしん')
  incoming('カウンター')
  P.getState().setAttackerStartHp(120)
  const { result } = renderHook(useBattleSequence)
  for (const seq of [result.current.result!, result.current.critResult!]) {
    const expected = [...seq.steps[0].defenderHpDist].reduce((p, [hp, q]) => p + ((183 - hp) * 2 >= 120 ? q : 0), 0)
    expect(seq.attackerFaintProb).toBeCloseTo(expected)
  }
  expect(result.current.critResult!.attackerFaintProb).toBeGreaterThan(result.current.result!.attackerFaintProb)
})

it('防御側の味方欄を被ダメのふくろだたきに反映し、最後の一発だけを返す', () => {
  incoming('ふくろだたき')
  D.getState().setMoveInput(0, { allyBaseAtks: [120, 10] })
  add('メタルバースト')
  const { result } = renderHook(useBattleSequence)
  const [r] = calculateMoveResults({ attacker: D.getState(), defender: A.getState(), field: F.getState() })
  expect(result.current.result!.steps[1].ruleDamage?.max).toBe(Math.floor(r.perHitResults![2].max * 1.5))
  expect(result.current.resolved[0].incomingEffects).toContain('3発')
})

it('防御側の一撃必殺は命中率を使い、がんじょうで無効なら生存する', () => {
  incoming('ぜったいれいど')
  const { result } = renderHook(useBattleSequence)
  expect(result.current.result!.attackerFaintProb).toBeCloseTo(0.2)
  act(() => A.getState().setAbility('がんじょう'))
  expect(result.current.result!.attackerFaintProb).toBe(0)
})

it('威力選択、味方欄、HP入力の初期化は枠単位', () => {
  A.getState().setMove(0, 'はきだす')
  A.getState().setMove(1, 'プレゼント')
  A.getState().setMove(2, 'ふくろだたき')
  render(<MoveSlots {...A.getState()} side="attacker" />)
  expect(screen.getByText('1回 100').getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('40').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('3回 300'))
  expect(A.getState().movePowers[0]).toBe(300)
  fireEvent.click(screen.getByText('＋味方'))
  fireEvent.change(screen.getByLabelText('技3 ふくろだたき 味方2のこうげき種族値'), { target: { value: 127 } })
  expect(screen.getByText('2発: 威力 18 / 17')).toBeTruthy()
  act(() => A.getState().setMove(1, 'じしん'))
  expect(A.getState().moveInputs[2].allyBaseAtks).toEqual([0, 127])
  act(() => A.getState().setPokemon(143))
  expect(A.getState().moveInputs[2]).toEqual(emptyMoveInput())
})
