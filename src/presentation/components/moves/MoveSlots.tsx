import { MoveInputFields } from './MoveInputFields'
import { ItemRepository } from '@/data/repositories/ItemRepository'
import { useState, useEffect, useMemo } from 'react'
import { MoveSelect } from './MoveSelect'
import { useAttackerStore, useDefenderStore, type PokemonStore } from '@/presentation/store/pokemonStore'
import { useFieldStore } from '@/presentation/store/fieldStore'
import type { ComputedStats, StatKey, StatusCondition, TerrainField, TypeName } from '@/domain/models/Pokemon'
import type { MoveRecord } from '@/data/schemas/types'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { calculateStats } from '@/application/usecases/CalculateStatsUseCase'
import { effectiveSpeed, effectiveWeight, resolveReversalPower, type PowerConditions } from '@/domain/calculators/SpecialMoveCalc'
import { resolveDisplayBasePower } from '@/domain/calculators/MovePowerResolution'
import {
  resolveAttackerGrounded,
  resolveDefenderGroundedForTerrain,
  resolveTerrainPulseType,
  resolveWeatherAwareMoveType,
} from '@/domain/calculators/MoveResolution'
import { typeColor } from '@/presentation/components/shared/typeColors'
import { MoveMetaChips } from './MoveMetaChips'

interface MoveSlotsProps {
  moves: PokemonStore['moves']
  setMove: PokemonStore['setMove']
  movePowers: PokemonStore['movePowers']
  setMovePower: PokemonStore['setMovePower']
  /**
   * この技リストを「撃つ側」がどちらのストアか。
   * - 'attacker': 攻撃側パネルの技（攻撃側 → 防御側）
   * - 'defender': 防御側パネルの「攻撃側被ダメ用の技」（防御側 → 攻撃側）
   */
  side: 'attacker' | 'defender'
  /** 攻撃側の実数値HP（きしかいせい / じたばた の最大HPとして使用） */
  maxHP?: number
}

/** 威力解決に必要な片側ぶんの文脈 */
interface SideContext {
  stats: ComputedStats
  rawStats: ComputedStats
  activated: boolean
  weight: number
  status: StatusCondition
  ranks: Record<StatKey, number>
  ability: string
  types: TypeName[]
  item: string | null
}

/** 可変威力技の威力の根拠を1行で説明する（ツールチップ用） */
function describeBasePower(
  move: MoveRecord,
  power: number,
  ctx: PowerConditions,
): string | undefined {
  switch (move.special) {
    case 'low-kick':
    case 'grass-knot':
      return `相手体重 ${effectiveWeight(ctx, 'defender').toFixed(1)}kg → 威力${power}`
    case 'heavy-slam': {
      const self = effectiveWeight(ctx, 'attacker')
      const other = effectiveWeight(ctx, 'defender')
      const ratio = other > 0 ? self / other : 0
      return `体重比 ${ratio.toFixed(1)}倍 (自分${self.toFixed(1)}kg / 相手${other.toFixed(1)}kg) → 威力${power}`
    }
    case 'electro-ball':
      return `S比 自分${effectiveSpeed(ctx, 'attacker')} / 相手${effectiveSpeed(ctx, 'defender')} → 威力${power}`
    case 'gyro-ball':
      return `S比 相手${effectiveSpeed(ctx, 'defender')} / 自分${effectiveSpeed(ctx, 'attacker')} → 威力${power}`
    case 'stored-power': {
      const sum = Object.values(ctx.attackerRankModifiers ?? {}).reduce((s, v) => s + Math.max(0, v), 0)
      return `ランク上昇 合計+${sum} → 威力${power}`
    }
    default:
      return undefined
  }
}

/** だいちのはどうのフィールド依存タイプ・威力の根拠（ツールチップ用） */
function describeTerrainPulse(
  move: MoveRecord,
  power: number,
  terrain: TerrainField,
  actingGrounded: boolean,
): string | undefined {
  if (move.special !== 'terrain-pulse') return undefined
  const terrainType = resolveTerrainPulseType(terrain)
  if (terrainType === null) return undefined
  if (!actingGrounded) return '使用者が接地していないため変化なし'
  return `${terrain}フィールド → ${terrainType}・威力${power}`
}

export function MoveSlots({ moves, setMove, movePowers, setMovePower, side, maxHP }: MoveSlotsProps) {
  const atkWind = useFieldStore(s => s.isAttackerTailwind)
  const defWind = useFieldStore(s => s.isDefenderTailwind)
  const weather = useFieldStore(s => s.weather)
  const terrain = useFieldStore(s => s.terrain)
  const isGravity = useFieldStore(s => s.isGravity)
  const atkGroundedToggle = useAttackerStore(s => s.grounded)
  const defGroundedToggle = useDefenderStore(s => s.grounded)

  const atkBaseStats = useAttackerStore(s => s.baseStats)
  const atkSp = useAttackerStore(s => s.sp)
  const atkNatures = useAttackerStore(s => s.statNatures)
  const atkRanks = useAttackerStore(s => s.ranks)
  const atkWeight = useAttackerStore(s => s.weight)
  const atkStatus = useAttackerStore(s => s.status)
  const atkTypes = useAttackerStore(s => s.types)
  const atkItem = useAttackerStore(s => s.itemName)
  const attackerAbility = useAttackerStore(s => s.effectiveAbility)
  const atkActivated = useAttackerStore(s => s.abilityActivated)

  const defBaseStats = useDefenderStore(s => s.baseStats)
  const defSp = useDefenderStore(s => s.sp)
  const defNatures = useDefenderStore(s => s.statNatures)
  const defRanks = useDefenderStore(s => s.ranks)
  const defWeight = useDefenderStore(s => s.weight)
  const defStatus = useDefenderStore(s => s.status)
  const defTypes = useDefenderStore(s => s.types)
  const defItem = useDefenderStore(s => s.itemName)
  const defenderAbility = useDefenderStore(s => s.effectiveAbility)
  const defActivated = useDefenderStore(s => s.abilityActivated)

  const attackerCtx = useMemo<SideContext>(() => ({
    stats: calculateStats({
      baseStats: atkBaseStats, sp: atkSp, statNatures: atkNatures, ranks: atkRanks,
    }),
    rawStats: calculateStats({ baseStats: atkBaseStats, sp: atkSp, statNatures: atkNatures }),
    activated: atkActivated,
    weight: atkWeight, status: atkStatus, ranks: atkRanks, ability: attackerAbility,
    types: atkTypes, item: atkItem,
  }), [atkBaseStats, atkSp, atkNatures, atkRanks, atkWeight, atkStatus, attackerAbility,
       atkTypes, atkItem, atkActivated])

  const defenderCtx = useMemo<SideContext>(() => ({
    stats: calculateStats({
      baseStats: defBaseStats, sp: defSp, statNatures: defNatures, ranks: defRanks,
    }),
    rawStats: calculateStats({ baseStats: defBaseStats, sp: defSp, statNatures: defNatures }),
    activated: defActivated,
    weight: defWeight, status: defStatus, ranks: defRanks, ability: defenderAbility,
    types: defTypes, item: defItem,
  }), [defBaseStats, defSp, defNatures, defRanks, defWeight, defStatus, defenderAbility,
       defTypes, defItem, defActivated])

  // 防御側パネルの「攻撃側被ダメ用の技」では防御側が撃つ側になる（useBattleSequence の incoming と同じ向き）
  const acting = side === 'attacker' ? attackerCtx : defenderCtx
  const target = side === 'attacker' ? defenderCtx : attackerCtx

  // だいちのはどう: 「撃つ側」が接地しているかでフィールドの効果が決まる
  const actingGrounded = useMemo(() => resolveAttackerGrounded({
    types: acting.types, ability: acting.ability, item: acting.item, isGravity,
  }), [acting.types, acting.ability, acting.item, isGravity])

  // ライジングボルト: 「受ける側」が接地しているかでエレキフィールドの威力2倍が決まる
  const targetGrounded = useMemo(() => resolveDefenderGroundedForTerrain({
    types: target.types, ability: target.ability, item: target.item,
    grounded: side === 'attacker' ? defGroundedToggle : atkGroundedToggle,
    isGravity, attackerAbility: acting.ability,
  }), [target.types, target.ability, target.item, side, defGroundedToggle, atkGroundedToggle,
       isGravity, acting.ability])

  // きしかいせい / じたばた 用の HP テキスト入力（スロットごと）
  const [hpInputs, setHpInputs] = useState<[string, string, string, string]>(['', '', '', ''])

  // 技が変わったら HP 入力をリセット
  useEffect(() => {
    setHpInputs(prev => {
      const next = [...prev] as typeof prev
      ;([0, 1, 2, 3] as const).forEach(slot => {
        const move = moves[slot] ? MoveRepository.findByName(moves[slot]!) : null
        if (move?.special !== 'reversal') next[slot] = ''
      })
      return next
    })
  }, [moves[0], moves[1], moves[2], moves[3]]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleHpChange(slot: 0 | 1 | 2 | 3, raw: string) {
    const next = [...hpInputs] as typeof hpInputs
    next[slot] = raw
    setHpInputs(next)

    const val = parseInt(raw, 10)
    const max = maxHP ?? 1
    if (!raw || isNaN(val) || val < 1) {
      setMovePower(slot, null)
      return
    }
    const clamped = Math.min(val, max)
    setMovePower(slot, resolveReversalPower(clamped, max))
  }

  return (
    <div className="space-y-1.5">
      <span className="label">技</span>
      <div className="grid grid-cols-2 gap-1.5">
        {([0, 1, 2, 3] as const).map(slot => {
          const moveName = moves[slot]
          const moveRecord = moveName ? MoveRepository.findByName(moveName) : null
          const isReversal   = moveRecord?.special === 'reversal'
          // ライジングボルトはエレキフィールドと受ける側の接地から自動で決まるため、威力選択は出さない
          const hasPowerOpts = (moveRecord?.powerOptions?.length ?? 0) > 0 && moveRecord?.name !== 'ライジングボルト'

          // きしかいせい / じたばた: 現在の威力を表示
          const currentHP = parseInt(hpInputs[slot], 10)
          const max = maxHP ?? 0
          const reversalPower =
            isReversal && !isNaN(currentHP) && currentHP >= 1
              ? resolveReversalPower(Math.min(currentHP, max), max)
              : movePowers[slot] ?? moveRecord?.power ?? null

          const displayType = moveRecord
            ? resolveWeatherAwareMoveType({
                moveType: moveRecord.type as TypeName,
                moveSpecial: moveRecord.special,
                weather,
                terrain,
                attackerGrounded: actingGrounded,
                attackerAbility: acting.ability,
              })
            : null

          // 表示威力は計算エンジンと同じ resolveBasePower を通す（可変威力の選択と HP 入力を優先）
          const selectedPower = movePowers[slot]
          let displayPower: number | null = null
          let powerTitle: string | undefined
          if (moveRecord) {
            if (hasPowerOpts && selectedPower != null && moveRecord.powerOptions!.includes(selectedPower) &&
                       moveRecord.name !== 'ライジングボルト') {
              displayPower = selectedPower
            } else if (isReversal) {
              displayPower = reversalPower
            } else {
              const context = {
                move: moveRecord,
                attackerStats: acting.stats,
                isAttackerTailwind: side === 'attacker' ? atkWind : defWind,
                isDefenderTailwind: side === 'attacker' ? defWind : atkWind,
                defenderStats: target.stats,
                attackerRawStats: acting.rawStats,
                defenderRawStats: target.rawStats,
                attackerAbilityActivated: acting.activated,
                defenderAbilityActivated: target.activated,
                attackerItem: acting.item,
                defenderItem: target.item,
                defenderAbility: target.ability,
                defenderStatus: target.status,
                attackerWeight: acting.weight,
                defenderWeight: target.weight,
                attackerStatus: acting.status,
                attackerRankModifiers: acting.ranks,
                weather,
                terrain,
                attackerGrounded: actingGrounded,
                defenderGrounded: targetGrounded,
                attackerAbility: acting.ability,
              }
              displayPower = resolveDisplayBasePower(context)
              powerTitle =
                describeTerrainPulse(moveRecord, displayPower, terrain, actingGrounded) ??
                describeBasePower(moveRecord, displayPower, context)
            }
          }
          if (moveRecord?.special === 'fling') displayPower = ItemRepository.findByName(acting.item ?? '')?.flingPower ?? null
          const typeBarColor = displayType ? typeColor(displayType) : 'transparent'

          return (
            <div key={slot} className="space-y-1">
              <div
                className="rounded"
                style={{ borderLeft: `3px solid ${typeBarColor}`, paddingLeft: moveRecord ? 4 : 0 }}
              >
                <MoveSelect
                  value={moveName}
                  onChange={name => setMove(slot, name)}
                  placeholder={`技${slot + 1}`}
                  slot={slot}
                />
              </div>
              {moveRecord && (
                <div className="pl-1">
                  <MoveMetaChips
                    move={moveRecord}
                    power={displayPower}
                    displayType={displayType ?? undefined}
                    powerTitle={powerTitle}
                  />
                  <MoveInputFields key={moveRecord.name} move={moveRecord} slot={slot} side={side}
                    userMax={acting.stats.hp} targetMax={target.stats.hp} flingPower={displayPower} />
                </div>
              )}

              {/* ── きしかいせい / じたばた: HP入力 ── */}
              {isReversal && moveName && (
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      min={1}
                      max={max || undefined}
                      value={hpInputs[slot]}
                      onChange={e => handleHpChange(slot, e.target.value)}
                      placeholder={max ? `HP (最大${max})` : 'HP入力'}
                      className="input-base w-full text-xs pr-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                  <span className="text-xs text-fg-muted whitespace-nowrap">
                    → 威力
                    <span className={`ml-1 font-medium ${reversalPower !== null ? 'text-fg' : 'text-fg-subtle'}`}>
                      {reversalPower ?? '—'}
                    </span>
                  </span>
                </div>
              )}

              {/* ── 可変威力ボタン (powerOptions, おはかまいり等) ── */}
              {hasPowerOpts && moveName && (
                <div className="flex flex-wrap gap-1" role="group" aria-label={moveName === 'はきだす' ? 'たくわえるの回数' : '威力の選択'}>
                  {moveName === 'はきだす' && <span className="w-full text-xs text-fg-muted">たくわえる</span>}
                  {moveRecord!.powerOptions!.map(p => (
                    <button
                      key={p}
                      aria-pressed={(movePowers[slot] ?? moveRecord!.power) === p}
                      type="button"
                      onClick={() => setMovePower(slot, p)}
                      className={`h-8 sm:h-7 min-w-10 flex-1 text-xs py-0.5 rounded border transition-colors ${
                        (movePowers[slot] ?? moveRecord!.power) === p
                          ? 'bg-accent-bg border-accent-border text-accent font-medium'
                          : 'text-fg-muted border-edge hover:bg-surface-3'
                      }`}
                    >
                      {moveName === 'はきだす' && (p / 100) + '回 '}{p}
                    </button>
                  ))}
                  {moveName === 'プレゼント' && <span className="w-full text-[11px] text-fg-muted">回復の場合: 相手HP +{Math.floor(target.stats.hp / 4)}</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
