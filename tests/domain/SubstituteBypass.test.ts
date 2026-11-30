import { describe, it, expect } from 'vitest'
import {
  SCREEN_BYPASS_ABILITIES,
  SUBSTITUTE_BYPASS_ABILITIES,
  ignoresScreens,
  resolveSubstituteBypass,
} from '@/domain/calculators/SubstituteBypass'

const sound = { flags: { sound: true } }
const plain = { flags: { sound: false } }

describe('SubstituteBypass', () => {
  it('定数', () => {
    expect([...SUBSTITUTE_BYPASS_ABILITIES].sort()).toEqual(['すじがねいり', 'すりぬけ'].sort())
    expect([...SCREEN_BYPASS_ABILITIES]).toEqual(['すりぬけ'])
  })

  it('すじがねいり: 非音技でも貫通（reason=ability）', () => {
    const r = resolveSubstituteBypass({ attackerAbility: 'すじがねいり', move: plain })
    expect(r.bypass).toBe(true)
    expect(r.reason).toBe('ability')
    expect(r.detail).toContain('すじがねいり')
    expect(r.detail).toContain('2026/12/2')
  })

  it('すりぬけ: 貫通。detail に壁も含む', () => {
    const r = resolveSubstituteBypass({ attackerAbility: 'すりぬけ', move: plain })
    expect(r).toMatchObject({ bypass: true, reason: 'ability' })
    expect(r.detail).toContain('壁')
  })

  it('無関係な特性 × 音技 = sound', () => {
    const r = resolveSubstituteBypass({ attackerAbility: 'ちどりあし', move: sound })
    expect(r).toEqual({ bypass: true, reason: 'sound', detail: '音技: みがわりを貫通' })
  })

  it('無関係な特性 × 非音技 = 貫通しない', () => {
    const r = resolveSubstituteBypass({ attackerAbility: 'ちどりあし', move: plain })
    expect(r).toEqual({ bypass: false, reason: null, detail: '' })
  })

  it('特性と音技が両方該当するときは特性が優先', () => {
    const r = resolveSubstituteBypass({ attackerAbility: 'すじがねいり', move: sound })
    expect(r.reason).toBe('ability')
    expect(r.detail).toContain('すじがねいり')
  })

  it('ignoresScreens', () => {
    expect(ignoresScreens('すりぬけ')).toBe(true)
    expect(ignoresScreens('すじがねいり')).toBe(false)
    expect(ignoresScreens('ちどりあし')).toBe(false)
  })
})
