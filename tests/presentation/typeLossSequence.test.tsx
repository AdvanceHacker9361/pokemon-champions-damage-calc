import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { useProgressionStore, type AttackPayload } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'

const id = (name: string) => PokemonRepository.findByName(name)!.id
const fill = (v: number): number[] => Array(16).fill(v)

function attackPayload(moveName: string): AttackPayload {
  const rolls = fill(1)
  return {
    label: moveName, moveName, rolls, rawRolls: rolls, usages: 1,
    minDmg: 1, maxDmg: 1, rawMin: 1, rawMax: 1, defenderMaxHp: 183, hadMultiscale: false,
    critRolls: rolls, rawCritRolls: rolls, critMin: 1, critMax: 1, rawCritMin: 1, rawCritMax: 1,
    critChance: 0, isForcedCrit: false,
  }
}

type Store = ReturnType<typeof useProgressionStore.getState>

/** 時系列を組み、各ステップ後の攻撃側の最大残HPを返す */
function attackerHpAfterSteps(build: (store: Store) => void): number[] {
  useProgressionStore.getState().clear()
  build(useProgressionStore.getState())
  const seq = renderHook(() => useBattleSequence()).result.current
  cleanup()
  expect(seq.result).not.toBeNull()
  return seq.result!.steps.map(s => Math.max(...s.attackerHpDist.keys()))
}

describe('タイプ消失: 攻守シミュレーションでの自動反映', () => {
  afterEach(() => {
    cleanup()
    useProgressionStore.getState().clear()
    useAttackerStore.getState().reset()
    useDefenderStore.getState().reset()
  })

  it('攻撃側が でんこうそうげき を使った後の じしん 被ダメは抜群でなくなる', () => {
    useAttackerStore.getState().setPokemon(id('ライチュウ'))
    useDefenderStore.getState().setPokemon(id('ガブリアス'))

    const withLoss = attackerHpAfterSteps(store => {
      store.addEventAfter(null, { kind: 'incoming', moveName: 'いわなだれ', crit: false })
      store.addAttack(attackPayload('でんこうそうげき'))
      store.addEventAfter(null, { kind: 'incoming', moveName: 'いわなだれ', crit: false })
    })
    const control = attackerHpAfterSteps(store => {
      store.addEventAfter(null, { kind: 'incoming', moveName: 'いわなだれ', crit: false })
      store.addAttack(attackPayload('１０まんボルト'))
      store.addEventAfter(null, { kind: 'incoming', moveName: 'いわなだれ', crit: false })
    })
    // いわ技は でんき に等倍のままなので、タイプ消失の有無で変わらない
    expect(withLoss).toEqual(control)

    const eq = (move: string) => attackerHpAfterSteps(store => {
      store.addEventAfter(null, { kind: 'incoming', moveName: 'マッドショット', crit: false })
      store.addAttack(attackPayload(move))
      store.addEventAfter(null, { kind: 'incoming', moveName: 'マッドショット', crit: false })
    })
    const lost = eq('でんこうそうげき')
    const kept = eq('１０まんボルト')
    // 使用前の被ダメは同じ（時系列より前には影響しない）
    expect(lost[0]).toBe(kept[0])
    const before = kept[0] - kept[2]
    const after = lost[0] - lost[2]
    // 使用後の じめん技は 2倍 → 等倍
    expect(before / after).toBeGreaterThan(1.8)
    expect(before / after).toBeLessThan(2.2)
  })

  it('パネルのトグルは時系列全体の初期状態として効く', () => {
    useAttackerStore.getState().setPokemon(id('カイリュー'))
    useDefenderStore.getState().setPokemon(id('ガブリアス'))
    const run = () => attackerHpAfterSteps(store => {
      store.addEventAfter(null, { kind: 'incoming', moveName: 'じしん', crit: false })
    })
    const max = run()[0]
    useAttackerStore.getState().setTypeLoss('roostActive', true)
    expect(run()[0]).toBeLessThan(max)
  })
})
