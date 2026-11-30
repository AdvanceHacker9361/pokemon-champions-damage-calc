import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { useAttackerStore, useDefenderStore, isFlashFireCarried } from '@/presentation/store/pokemonStore'
import { useResultStore } from '@/presentation/store/resultStore'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useDamageCalc } from '@/presentation/hooks/useDamageCalc'
import { useBattleSequence } from '@/presentation/hooks/useBattleSequence'
import { snapshotLiveState, restoreState, cloneSnapshot, clonePokemonSnapshot } from '@/presentation/store/sessionSnapshot'
import { normalizeBuildSnapshot } from '@/presentation/store/buildLibraryStore'
import { executeDamageCalculation, type PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import type { BaseStats, TypeName } from '@/domain/models/Pokemon'

const HOUNDOOM = 229   // ヘルガー（第3特性 もらいび）→ メガヘルガー（サンパワー）
const HEATRAN = 485    // ヒードラン（もらいび）→ メガヒードラン（みずがため）
const FIRE = 'かえんほうしゃ'

afterEach(() => {
  cleanup()
  useProgressionStore.getState().clear()
  useAttackerStore.getState().reset()
  useDefenderStore.getState().reset()
  useResultStore.getState().setResults([])
})

/** ヘルガーを もらいび 発動状態にする */
function setupHoundoom() {
  const s = useAttackerStore.getState()
  s.setPokemon(HOUNDOOM)
  useAttackerStore.getState().setAbility('もらいび')
  useAttackerStore.getState().setMove(0, FIRE)
  useAttackerStore.getState().setSp('spa', 32)
  useDefenderStore.getState().setPokemon(445) // ガブリアス（ほのお等倍ではないが比較は同一防御側同士）
}

function fireResultMax(): number {
  const hook = renderHook(() => useDamageCalc())
  const r = useResultStore.getState().results.find(x => x.moveName === FIRE)
  hook.unmount()
  expect(r).toBeDefined()
  return r!.result.max
}

describe('もらいび: ストアの状態遷移（メガシンカ後の引き継ぎ）', () => {
  it('条件トグルは flashFireBoosted と同期し、メガシンカ ON/OFF をまたいで保持される', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    expect(useAttackerStore.getState().flashFireBoosted).toBe(true)

    useAttackerStore.getState().setMega(true)
    let st = useAttackerStore.getState()
    expect(st.effectiveAbility).toBe('サンパワー')
    expect(st.flashFireBoosted).toBe(true)
    expect(st.abilityActivated).toBe(false) // サンパワーの条件ではない
    expect(isFlashFireCarried(st)).toBe(true)

    useAttackerStore.getState().setMega(false)
    st = useAttackerStore.getState()
    expect(st.effectiveAbility).toBe('もらいび')
    expect(st.abilityActivated).toBe(true)
    expect(isFlashFireCarried(st)).toBe(false) // 非メガでは従来の条件トグル経路
  })

  it('メガ中に引き継ぎトグルを OFF → メガ解除で条件トグルも OFF', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setMega(true)
    useAttackerStore.getState().setFlashFireBoosted(false)
    useAttackerStore.getState().setMega(false)
    expect(useAttackerStore.getState().abilityActivated).toBe(false)
  })

  it('メガシンカ後もほのお技のダメージはステータス・特性差以外変わらない', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setMega(true)
    const carried = fireResultMax()

    // 同じメガ状態で、特性もらいび＋発動の参照計算（サンパワーは晴れ以外で無効なので差は出ない）
    const st = useAttackerStore.getState()
    const ref = executeDamageCalculation({
      attacker: {
        baseStats: st.baseStats, types: st.types, sp: st.sp, statNatures: st.statNatures,
        abilityName: 'もらいび', abilityActivated: true, itemName: null, ranks: {}, status: null,
        weight: st.weight, speciesName: st.pokemonName,
      },
      defender: {
        baseStats: useDefenderStore.getState().baseStats, types: useDefenderStore.getState().types,
        sp: useDefenderStore.getState().sp, statNatures: useDefenderStore.getState().statNatures,
        abilityName: useDefenderStore.getState().effectiveAbility, itemName: null, ranks: {}, status: null,
        weight: useDefenderStore.getState().weight,
      },
      move: MoveRepository.findByName(FIRE)!,
      field: createDefaultBattleField(),
    })
    expect(carried).toBe(ref.max)

    useAttackerStore.getState().setFlashFireBoosted(false)
    expect(fireResultMax()).toBeLessThan(carried)
  })

  it('ポケモン変更・特性変更で解除される', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setAbility('はやおき')
    expect(useAttackerStore.getState().flashFireBoosted).toBe(false)

    useAttackerStore.getState().setAbility('もらいび')
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setMega(true)
    useAttackerStore.getState().setPokemon(HEATRAN)
    expect(useAttackerStore.getState().flashFireBoosted).toBe(false)
  })

  it('スナップショット往復で保持され、旧タブ（フィールド欠落）は条件トグルから導出される', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setMega(true)
    const snap = cloneSnapshot(snapshotLiveState())
    expect(snap.attacker.flashFireBoosted).toBe(true)

    useAttackerStore.getState().reset()
    restoreState(snap)
    expect(useAttackerStore.getState().flashFireBoosted).toBe(true)
    expect(useAttackerStore.getState().isMega).toBe(true)

    // 旧形式: flashFireBoosted を持たない
    const legacyBase = { ...snap.attacker, isMega: false, megaKey: null, effectiveAbility: 'もらいび', abilityActivated: true }
    const legacy: Record<string, unknown> = { ...legacyBase }
    delete legacy.flashFireBoosted
    expect(clonePokemonSnapshot(legacy as unknown as typeof snap.attacker).flashFireBoosted).toBe(true)
    const legacyOff: Record<string, unknown> = { ...legacyBase, abilityActivated: false }
    delete legacyOff.flashFireBoosted
    expect(clonePokemonSnapshot(legacyOff as unknown as typeof snap.attacker).flashFireBoosted).toBe(false)
  })

  it('ビルドライブラリの正規化では戦闘中フラグとしてリセットされる', () => {
    setupHoundoom()
    useAttackerStore.getState().setAbilityActivated(true)
    useAttackerStore.getState().setMega(true)
    const normalized = normalizeBuildSnapshot(clonePokemonSnapshot(useAttackerStore.getState()))
    expect(normalized.flashFireBoosted).toBe(false)
  })
})

describe('もらいび: 時系列のメガシンカイベント', () => {
  /** 防御側ヒードランの かえんほうしゃ（攻守入替）を、攻撃側 HP 330 のノーマル単に撃つ */
  function setup(flashFire: boolean) {
    useAttackerStore.getState().setPokemon(445)
    useAttackerStore.setState({
      baseStats: { hp: 255, atk: 100, def: 100, spa: 100, spd: 200, spe: 100 },
      types: ['ノーマル'],
    })
    useDefenderStore.getState().setPokemon(HEATRAN)
    useDefenderStore.getState().setMove(0, FIRE)
    if (flashFire) useDefenderStore.getState().setAbilityActivated(true)
    useDefenderStore.getState().setMega(true)
    expect(useDefenderStore.getState().flashFireBoosted).toBe(flashFire)
  }

  function run() {
    const store = useProgressionStore.getState()
    store.clear()
    store.addEventAfter(null, { kind: 'incoming', moveName: FIRE, crit: false })
    store.addEventAfter(null, { kind: 'megaEvolve', side: 'defender', megaKey: 'mega-heatran' })
    store.addEventAfter(null, { kind: 'incoming', moveName: FIRE, crit: false })
    const seq = renderHook(() => useBattleSequence()).result.current
    cleanup()
    expect(seq.result).not.toBeNull()
    return seq.result!
  }

  /** 防御側（ヒードラン）を攻撃側として直接計算した被ダメの [min, max] */
  function expectedRange(form: 'base' | 'mega', flashFire: boolean): [number, number] {
    const d = useDefenderStore.getState()
    const a = useAttackerStore.getState()
    const base = PokemonRepository.findById(HEATRAN)!
    const mega = PokemonRepository.getMegaByKey('mega-heatran')!
    const atkState: PokemonBattleState = form === 'base'
      ? {
          baseStats: base.baseStats as BaseStats, types: base.types as TypeName[],
          sp: d.sp, statNatures: d.statNatures, abilityName: 'もらいび', abilityActivated: flashFire,
          itemName: null, ranks: {}, status: null, weight: base.weight,
        }
      : {
          baseStats: mega.baseStats as BaseStats, types: mega.types as TypeName[],
          sp: d.sp, statNatures: d.statNatures, abilityName: 'みずがため', flashFireBoosted: flashFire,
          itemName: null, ranks: {}, status: null, weight: mega.weight ?? base.weight,
        }
    const res = executeDamageCalculation({
      attacker: atkState,
      defender: {
        baseStats: a.baseStats, types: a.types, sp: a.sp, statNatures: a.statNatures,
        abilityName: a.effectiveAbility, itemName: null, ranks: {}, status: null, weight: a.weight,
      },
      move: MoveRepository.findByName(FIRE)!,
      field: createDefaultBattleField(),
    })
    return [res.min, res.max]
  }

  it.each([true, false])('メガシンカ前は元の姿のもらいび、後は引き継ぎフラグで計算する（状態=%s）', (flashFire) => {
    setup(flashFire)
    const maxHp = calculateHP(useAttackerStore.getState().baseStats.hp, useAttackerStore.getState().sp.hp)
    expect(maxHp).toBe(330)
    const result = run()
    expect(result.steps).toHaveLength(3)

    const hp = (i: number) => Array.from(result.steps[i].attackerHpDist.keys())
    const [b1, b2] = expectedRange('base', flashFire)
    const [m1, m2] = expectedRange('mega', flashFire)
    expect(Math.max(...hp(0))).toBe(maxHp - b1)
    expect(Math.min(...hp(0))).toBe(maxHp - b2)
    expect(maxHp - b2 - m2).toBeGreaterThan(0) // 2発で瀕死にならない前提
    expect(Math.max(...hp(2))).toBe(maxHp - b1 - m1)
    expect(Math.min(...hp(2))).toBe(maxHp - b2 - m2)
  })

  it('状態 ON はメガ後の被ダメを OFF より大きくする', () => {
    setup(true)
    const on = expectedRange('mega', true)
    const off = expectedRange('mega', false)
    expect(on[1]).toBeGreaterThan(off[1])
  })
})
