import { describe, expect, it } from 'vitest'
import {
  escalatingPowers, multiHitBadgeText, resolveCritBadge, resolveDisguiseLabel,
  resolveHitRate, rollsHeading, shouldShowPowerBadge,
} from '@/presentation/components/results/damageRow/rowDerived'
import { rollKoClass } from '@/presentation/components/results/damageRow/rowStyles'
import { buildRowAttackPayload } from '@/presentation/components/results/damageRow/buildRowAttackPayload'
import type { DamageResult } from '@/domain/models/DamageResult'
import type { MoveData } from '@/domain/models/Move'

const dist = [{ hits: 2, prob: 0.5 }, { hits: 5, prob: 0.5 }]

describe('rowDerived', () => {
  it('escalatingPowers は escalating のみ威力列を返す', () => {
    expect(escalatingPowers({ type: 'escalating', powers: [20, 40, 60] })).toEqual([20, 40, 60])
    expect(escalatingPowers({ type: 'fixed', count: 2 })).toBeNull()
    expect(escalatingPowers({ type: 'variable' })).toBeNull()
    expect(escalatingPowers(null)).toBeNull()
  })

  it('multiHitBadgeText', () => {
    expect(multiHitBadgeText({ type: 'fixed', count: 3 }, '', null)).toBe('固定3回')
    expect(multiHitBadgeText({ type: 'escalating', powers: [20, 40] }, '', null)).toBe('20→40')
    expect(multiHitBadgeText({ type: 'variable' }, 'スキルリンク', null)).toBe('確定5回')
    expect(multiHitBadgeText({ type: 'variable' }, '', 'いかさまダイス')).toBe('4〜5回')
    expect(multiHitBadgeText({ type: 'variable' }, '', null)).toBe('2〜5回')
  })

  it('shouldShowPowerBadge: 段階威力型は出さず、可変威力は出す', () => {
    const base = { power: 50, special: null } as unknown as MoveData
    expect(shouldShowPowerBadge(undefined, null, 50)).toBe(false)
    expect(shouldShowPowerBadge(base, { type: 'escalating', powers: [20] }, 50)).toBe(false)
    expect(shouldShowPowerBadge(base, null, 50)).toBe(false)
    expect(shouldShowPowerBadge(base, null, 80)).toBe(true)
    expect(shouldShowPowerBadge({ ...base, special: 'low-kick' }, null, 50)).toBe(true)
    expect(shouldShowPowerBadge({ ...base, powerOptions: [50, 100] }, null, 50)).toBe(true)
    expect(shouldShowPowerBadge(base, null, 0)).toBe(false)
  })

  it('resolveDisguiseLabel', () => {
    const p = { isDisguiseIntact: true, isParentalBond: false, perHitCount: undefined, variableMultiHitDist: dist }
    expect(resolveDisguiseLabel({ ...p, isDisguiseIntact: false, multiHit: null })).toBe('')
    expect(resolveDisguiseLabel({ ...p, isParentalBond: true, multiHit: null })).toBe('ばけのかわ発動（親を無効 → 子ダメのみ）')
    expect(resolveDisguiseLabel({ ...p, multiHit: { type: 'escalating', powers: [1, 2, 3] }, perHitCount: 3 }))
      .toBe('ばけのかわ発動（1発目無効 → 残2発）')
    expect(resolveDisguiseLabel({ ...p, multiHit: { type: 'escalating', powers: [1] }, perHitCount: 1 }))
      .toBe('ばけのかわ発動（全弾無効）')
    expect(resolveDisguiseLabel({ ...p, multiHit: { type: 'fixed', count: 2 } })).toBe('ばけのかわ発動（1発目無効 → 残1発）')
    expect(resolveDisguiseLabel({ ...p, multiHit: { type: 'variable' } })).toBe('ばけのかわ発動（1発目無効 → 残1〜4発加重）')
    expect(resolveDisguiseLabel({ ...p, multiHit: { type: 'variable' }, variableMultiHitDist: [{ hits: 5, prob: 1 }] }))
      .toBe('ばけのかわ発動（1発目無効 → 残4発）')
    expect(resolveDisguiseLabel({ ...p, multiHit: null })).toBe('ばけのかわ発動（全弾無効）')
  })

  it('resolveHitRate', () => {
    const b = { defenderGlaiveRush: false, accuracy: 90, isGravity: false, attackerItem: null }
    expect(resolveHitRate(b)).toBeCloseTo(0.9)
    expect(resolveHitRate({ ...b, accuracy: null })).toBe(1)
    expect(resolveHitRate({ ...b, defenderGlaiveRush: true })).toBe(1)
    expect(resolveHitRate({ ...b, attackerItem: 'こうかくレンズ' })).toBeCloseTo(0.99)
    expect(resolveHitRate({ ...b, isGravity: true })).toBe(1)
  })

  it('resolveCritBadge / rollsHeading / rollKoClass', () => {
    expect(resolveCritBadge(true, 1)).toBeNull()
    expect(resolveCritBadge(false, 1)?.text).toBe('確定急所')
    expect(resolveCritBadge(false, 0.5)?.text).toBe('急所1/2')
    expect(resolveCritBadge(false, 0.125)?.text).toBe('急所1/8')
    expect(resolveCritBadge(false, 1 / 24)).toBeNull()
    expect(rollsHeading(true, false, null)).toBe('合算乱数（親+子）')
    expect(rollsHeading(true, true, null)).toBe('子ダメ16乱数')
    expect(rollsHeading(false, true, { type: 'variable' })).toBe('最少残弾（1発分）16乱数')
    expect(rollsHeading(false, true, null)).toBe('実効ダメ16乱数')
    expect(rollsHeading(false, false, null)).toBe('16乱数')
    expect(rollKoClass(100, 100)).toBe('text-danger-1 font-bold')
    expect(rollKoClass(50, 100)).toBe('text-danger-2')
    expect(rollKoClass(34, 100)).toBe('text-danger-3')
    expect(rollKoClass(10, 100)).toBe('text-fg-subtle')
  })
})

describe('buildRowAttackPayload', () => {
  const rolls = Array.from({ length: 16 }, (_, i) => 30 + i)
  const res = (r: number[]) => ({ rolls: r }) as unknown as DamageResult
  const input = {
    attackerName: 'テスト', moveName: 'じしん', isCritical: false, isParentalBond: false,
    isDisguiseIntact: false, isForcedCrit: false, hadMultiscale: false, multiHit: null,
    moveCritChance: 1 / 24, variableMultiHitDist: dist,
    rolls, rawRolls: rolls, effectiveRolls: rolls,
    critRollsBase: rolls, rawCritRollsBase: rolls, effectiveCritRolls: rolls,
    activeRawResult: undefined, rawCritResult: undefined, defenderMaxHp: 200,
  }

  it('シェルアームズ物理化のときだけ contact: true を付ける', () => {
    expect(buildRowAttackPayload(input).contact).toBeUndefined()
    expect(buildRowAttackPayload({ ...input, shellSideArmPhysical: false }).contact).toBeUndefined()
    expect(buildRowAttackPayload({ ...input, shellSideArmPhysical: true }).contact).toBe(true)
  })

  it('段階威力型の各発結果はヒット別ロールとして保存される', () => {
    const hits = [res([1, 2]), res([3, 4]), res([5, 6])]
    const payload = buildRowAttackPayload({
      ...input,
      multiHit: { type: 'escalating', powers: [20, 40, 60] },
      perHitResults: hits, critPerHitResults: hits,
    })
    expect(payload.perHitRolls).toEqual([[1, 2], [3, 4], [5, 6]])
    expect(payload.perHitRolls?.[0]).not.toBe(hits[0].rolls)
  })

  it('みがわり貫通は攻撃側特性から解決される', () => {
    expect(buildRowAttackPayload({ ...input, attackerAbility: 'すりぬけ' }).bypassesSubstitute).toBe(true)
    expect(buildRowAttackPayload({ ...input, attackerAbility: 'いかく' }).bypassesSubstitute).toBe(false)
  })
})
