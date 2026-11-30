import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import type { MoveData } from '@/domain/models/Move'
import {
  calculateMoveResults,
  type MoveSelectionState,
} from '@/application/usecases/CalculateMoveResultsUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { createSpDistribution } from '@/domain/models/StatPoints'
import type { TypeName } from '@/domain/models/Pokemon'

const neutralNatures = { atk: 1.0, def: 1.0, spa: 1.0, spd: 1.0, spe: 1.0 }

function attacker(moveName: string, abilityName = 'げきりゅう'): MoveSelectionState {
  return {
    baseStats: { hp: 100, atk: 130, def: 80, spa: 120, spd: 80, spe: 100 },
    types: ['みず'] as TypeName[],
    sp: createSpDistribution({ atk: 32, spa: 32 }),
    statNatures: neutralNatures,
    abilityName,
    itemName: null,
    ranks: {},
    status: null,
    weight: 50,
    moves: [moveName, null, null, null],
    movePowers: [null, null, null, null],
  }
}

function defender(abilityName: string, defRank = 0): PokemonBattleState {
  return {
    baseStats: { hp: 120, atk: 80, def: 100, spa: 80, spd: 100, spe: 60 },
    types: ['ノーマル'] as TypeName[],
    sp: createSpDistribution({ hp: 32 }),
    statNatures: neutralNatures,
    abilityName,
    itemName: null,
    ranks: { def: defRank },
    status: null,
    weight: 100,
  }
}

function calc(moveName: string, def: PokemonBattleState, atkAbility?: string) {
  const results = calculateMoveResults({
    attacker: attacker(moveName, atkAbility),
    defender: def,
    field: createDefaultBattleField(),
  })
  expect(results).toHaveLength(1)
  return results[0]
}

/**
 * 現行データに「確定急所でない物理みずの連続技」は無い（すいりゅうれんだは確定急所で、
 * 急所はぼうぎょ上昇を無視する）。そのため検証用の技をリポジトリに差し込む
 */
const realFindByName = MoveRepository.findByName.bind(MoveRepository)
function testMove(name: string): MoveData | undefined {
  const base = realFindByName('すいりゅうれんだ')
  if (!base) return undefined
  if (name === 'テストみず3連') {
    return { ...base, name, alwaysCrit: undefined, multiHit: { type: 'fixed', count: 3 } }
  }
  if (name === 'テストみず2-5回') {
    return { ...base, name, alwaysCrit: undefined, multiHit: { type: 'variable' } }
  }
  return undefined
}

describe('みずがため: 連続技のヒットごとに ぼうぎょ +2', () => {
  beforeEach(() => {
    vi.spyOn(MoveRepository, 'findByName').mockImplementation(name => testMove(name) ?? realFindByName(name))
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('物理みずの固定連続技（3発）は 2発目 B+2・3発目 B+4 で計算する', () => {
    const r = calc('テストみず3連', defender('みずがため'))
    expect(r.weakArmorPerHitResults).toHaveLength(3)
    const [h1, h2, h3] = r.weakArmorPerHitResults!
    // 1発目はランク変化前（単発計算と同じ）
    expect(h1.rolls).toEqual(r.result.rolls)
    // 2発目 = ぼうぎょ +2 の単発計算
    expect(h2.rolls).toEqual(calc('テストみず3連', defender('みずがため', 2)).result.rolls)
    // 3発目 = ぼうぎょ +4
    expect(h3.rolls).toEqual(calc('テストみず3連', defender('みずがため', 4)).result.rolls)
    expect(h2.max).toBeLessThan(h1.max)
    // 2発目以降用 rawResult も B+2
    expect(r.rawResult?.rolls).toEqual(h2.rolls)
  })

  it('上限 +6 でクランプする', () => {
    const r = calc('テストみず3連', defender('みずがため', 5))
    const capped = calc('テストみず3連', defender('みずがため', 6)).result.rolls
    expect(r.weakArmorPerHitResults![1].rolls).toEqual(capped)
    expect(r.weakArmorPerHitResults![2].rolls).toEqual(capped)
  })

  it('みず以外の連続技は変化しない（ダブルアタック）', () => {
    const r = calc('ダブルアタック', defender('みずがため'))
    expect(r.weakArmorPerHitResults).toBeUndefined()
    expect(r.rawResult).toBeUndefined()
  })

  it('特殊のみず連続技（みずしゅりけん、とくぼうで受ける）は変化しない', () => {
    const r = calc('みずしゅりけん', defender('みずがため'))
    expect(r.weakArmorVariableRawResults).toBeUndefined()
    expect(r.rawResult).toBeUndefined()
  })

  it('単発のみず技は変化しない（rawResult は生成されるが 1 発目の結果は B+0）', () => {
    const plain = calc('アクアブレイク', defender('マイペース')).result.rolls
    expect(calc('アクアブレイク', defender('みずがため')).result.rolls).toEqual(plain)
  })

  it('おやこあいの子ヒットは B+2 で計算する', () => {
    const r = calc('アクアブレイク', defender('みずがため'), 'おやこあい')
    const childRef = calc('アクアブレイク', defender('みずがため', 2), 'おやこあい').result.rolls
    expect(r.rawResult?.rolls).toEqual(childRef)
  })

  it('かたやぶりでも消えない（ダメージ後に発動するため）', () => {
    const r = calc('テストみず3連', defender('みずがため'), 'かたやぶり')
    expect(r.weakArmorPerHitResults![1].rolls)
      .toEqual(calc('テストみず3連', defender('みずがため', 2), 'かたやぶり').result.rolls)
  })

  it('物理みずの変動連続技は 3〜5発目を B+4 / B+6 / B+6（上限）で計算する', () => {
    const r = calc('テストみず2-5回', defender('みずがため'))
    expect(r.rawResult?.rolls).toEqual(calc('テストみず2-5回', defender('みずがため', 2)).result.rolls)
    const ref = (rank: number) => calc('テストみず2-5回', defender('みずがため', rank)).result.rolls
    expect(r.weakArmorVariableRawResults?.map(x => x.rolls)).toEqual([ref(4), ref(6), ref(6)])
  })

  it('実データのすいりゅうれんだ（確定急所）は急所がぼうぎょ上昇を無視するため各発同じ', () => {
    const r = calc('すいりゅうれんだ', defender('みずがため'))
    const [h1, h2, h3] = r.weakArmorPerHitResults!
    expect(h2.rolls).toEqual(h1.rolls)
    expect(h3.rolls).toEqual(h1.rolls)
  })
})
