import { TypeBadge } from '@/presentation/components/shared/Badge'
import { describeOutcome } from './describeOutcome'
import { useEffect, useRef, useState } from 'react'
import { resolveSubstituteBypass } from '@/domain/calculators/SubstituteBypass'
import type { DamageResult } from '@/domain/models/DamageResult'
import { resolveKoVisual, koLabelText } from '@/presentation/utils/koColor'
import { DamageBar } from './DamageBar'
import {
  calcVariableMultiHitKoWithCrit,
  getVariableMultiHitDist,
  meanRoll,
} from '@/domain/calculators/KoProbabilityCalc'
import { calcCritChance } from '@/domain/calculators/CritRank'
import { computeMoveDisplaySummary } from '@/presentation/hooks/computeMoveDisplaySummary'
import { recoilRateForMove, calcRecoilRange } from '@/domain/calculators/RecoilCalc'
import { calcDrainRange } from '@/domain/calculators/DrainCalc'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useFieldStore } from '@/presentation/store/fieldStore'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { resolveAttackerGrounded, resolveWeatherAwareMoveType } from '@/domain/calculators/MoveResolution'
import type { MultiHitData } from '@/domain/models/Move'
import { VariableMultiHitPanel } from './VariableMultiHitPanel'
import { MoveBadges } from './damageRow/MoveBadges'
import { DisguiseLine, ParentalBondLine, RecoilLine, DrainLine } from './damageRow/InfoLines'
import { RollsPanel } from './damageRow/RollsPanel'
import { RowActions } from './damageRow/RowActions'
import { buildRowAttackPayload } from './damageRow/buildRowAttackPayload'
import {
  resolveCritBadge, resolveDisguiseLabel, resolveHitRate, shouldShowPowerBadge,
} from './damageRow/rowDerived'

interface DamageResultRowProps {
  outcome?: DamageResult['outcome']
  moveName: string
  result: DamageResult
  critResult: DamageResult
  /** 段階威力型の各発個別結果 */
  perHitResults?: DamageResult[]
  critPerHitResults?: DamageResult[]
  /** マルチスケイル無効時（2発目以降用）の素ダメ結果 */
  rawResult?: DamageResult
  rawCritResult?: DamageResult
  /** くだけるよろい発動時の固定多段技の各発個別結果 */
  weakArmorPerHitResults?: DamageResult[]
  weakArmorCritPerHitResults?: DamageResult[]
  /** くだけるよろい + 変動連続技用: B-2,-3,-4 の追加素ダメ（3〜5発目用）*/
  weakArmorVariableRawResults?: DamageResult[]
  weakArmorVariableRawCritResults?: DamageResult[]
  /** シェルアームズが物理（接触）技として計算された */
  shellSideArmPhysical?: boolean
}

export function DamageResultRow(props: DamageResultRowProps) {
  const {
    moveName, result, critResult,
    weakArmorPerHitResults: weakArmorPerHitResultsNormal, weakArmorCritPerHitResults,
    weakArmorVariableRawResults, weakArmorVariableRawCritResults,
  } = props
  const { min, max, defenderMaxHp } = result
  const [rollsExpanded, setRollsExpanded] = useState(false)
  const [multiHitExpanded, setMultiHitExpanded] = useState(false)
  const [pbExpanded, setPbExpanded] = useState(false)
  const [added, setAdded] = useState(false)
  const [isCritical, setIsCritical] = useState(false)

  const addEntry = useProgressionStore(s => s.addAttack)
  // この技が時系列（progressionStore）に既に何回加算されているか
  const addedCount = useProgressionStore(s =>
    s.events.reduce((n, e) => (e.kind === 'attack' && e.moveName === moveName ? n + e.usages : n), 0))
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (addedTimer.current) clearTimeout(addedTimer.current) }, [])
  const attackerName = useAttackerStore(s => s.pokemonName)
  const attackerAbility = useAttackerStore(s => s.effectiveAbility)
  const attackerItem = useAttackerStore(s => s.itemName)
  const attackerTypes = useAttackerStore(s => s.types)
  const focusEnergyActive = useAttackerStore(s => s.focusEnergyActive)
  const attackerRanks = useAttackerStore(s => s.ranks)
  const setAttackerRank = useAttackerStore(s => s.setRank)
  const attackerBaseHp = useAttackerStore(s => s.baseStats.hp)
  const attackerSpHp = useAttackerStore(s => s.sp.hp)
  const defenderGlaiveRush = useDefenderStore(s => s.glaiveRushVulnerable)
  const defenderAbility = useDefenderStore(s => s.effectiveAbility)
  const defenderAbilityActivated = useDefenderStore(s => s.abilityActivated)
  const weather = useFieldStore(s => s.weather)
  const terrain = useFieldStore(s => s.terrain)
  const isGravity = useFieldStore(s => s.isGravity)

  const outcome = props.outcome ?? result.outcome
  const description = describeOutcome(result, outcome)
  const isParentalBond = !result.damageRule && moveName !== 'ふくろだたき' && attackerAbility === 'おやこあい'
  const isDisguiseIntact = !result.damageRule && defenderAbility === 'ばけのかわ' && defenderAbilityActivated

  const moveRecord = MoveRepository.findByName(moveName)
  const substituteBypass = resolveSubstituteBypass({
    attackerAbility,
    move: { flags: { sound: moveRecord?.flags?.sound === true } },
  })
  const displayMoveType = moveRecord
    ? resolveWeatherAwareMoveType({
        moveType: moveRecord.type,
        moveSpecial: moveRecord.special,
        weather,
        terrain,
        attackerGrounded: resolveAttackerGrounded({
          types: attackerTypes,
          ability: attackerAbility,
          item: attackerItem,
          isGravity,
        }),
        attackerAbility,
      })
    : null
  const multiHit: MultiHitData | null | undefined = moveName === 'ふくろだたき' && props.perHitResults
    ? { type: 'escalating', powers: props.perHitResults.map(r => r.basePower) }
    : moveRecord?.multiHit
  // 計算に実際に使われた基本威力（けたぐり・ジャイロボール・可変威力技等）。急所でも同値。
  const resolvedBasePower = result.basePower
  // 段階威力型は multiHit バッジ側で 20→40→60 と表示するため重複表示しない
  const showPowerBadge = shouldShowPowerBadge(moveRecord, multiHit, resolvedBasePower)
  const variableMultiHitDist = getVariableMultiHitDist(attackerAbility, attackerItem)
  const perHitResults = isCritical ? props.critPerHitResults : props.perHitResults
  const weakArmorPerHitResults = isCritical ? weakArmorCritPerHitResults : weakArmorPerHitResultsNormal
  const weakArmorVariableRawActive = isCritical ? weakArmorVariableRawCritResults : weakArmorVariableRawResults

  const activeResult = isCritical ? critResult : result

  const HP_FULL_ABILITIES = new Set(['マルチスケイル', 'ファントムガード'])
  const activeRawResult = isCritical ? props.rawCritResult : props.rawResult
  const hadHpFullAbility = HP_FULL_ABILITIES.has(defenderAbility) && defenderAbilityActivated
  const hadMultiscale = hadHpFullAbility || !!props.rawResult

  const isForcedCrit = (moveRecord?.alwaysCrit === true) || isCritical
  const moveCritChance = calcCritChance({
    moveCritBonus: moveRecord?.critChance ?? 0,
    attackerAbility,
    attackerItem,
    focusEnergyActive,
    attackerPokemonName: attackerName,
  })

  // 表示用の実効ダメージ（ばけのかわ・おやこあい・多段合計・段階低下・変動連続技加重）は
  // DamageSummaryHeader と共有する computeMoveDisplaySummary に一本化している
  const displaySummary = computeMoveDisplaySummary({
    result: activeResult,
    rawResult: activeRawResult,
    perHitResults,
    weakArmorPerHitResults,
    weakArmorVariableRawResults: weakArmorVariableRawActive,
    multiHit, isParentalBond, isDisguiseIntact, variableMultiHitDist,
  })
  const critDisplaySummary = computeMoveDisplaySummary({
    result: critResult,
    rawResult: props.rawCritResult,
    perHitResults: props.critPerHitResults,
    weakArmorPerHitResults: weakArmorCritPerHitResults,
    weakArmorVariableRawResults: weakArmorVariableRawCritResults,
    multiHit, isParentalBond, isDisguiseIntact, variableMultiHitDist,
  })

  const rolls = displaySummary.rolls
  const rawRolls = displaySummary.rawRolls
  const childRollsArr = displaySummary.childRolls
  const effectiveRolls = displaySummary.effectiveRolls
  const disguiseFlatDmg = displaySummary.disguiseFlatDmg
  const weakArmorVariableRawRollsByHit = displaySummary.weakArmorVariableRawRollsByHit
  const variableFirstRolls = displaySummary.variableFirstRolls
  const variableRawRolls = displaySummary.variableRawRolls
  const displayEffectiveRolls = displaySummary.displayRolls
  const displayMin = displaySummary.min
  const displayMax = displaySummary.max
  const displayPercentMin = displaySummary.percentMin
  const displayPercentMax = displaySummary.percentMax
  const displayKoResult = displaySummary.koResult

  const critRollsBase = critDisplaySummary.rolls
  const rawCritRollsBase = critDisplaySummary.rawRolls
  const effectiveCritRolls = critDisplaySummary.effectiveRolls
  const displayEffectiveCritRolls = critDisplaySummary.displayRolls
  const variableFirstCritRolls = critDisplaySummary.variableFirstRolls
  const variableRawCritRolls = critDisplaySummary.variableRawRolls
  const weakArmorVariableRawCritRollsByHit = critDisplaySummary.weakArmorVariableRawRollsByHit

  const disguiseLabel = resolveDisguiseLabel({
    isDisguiseIntact, isParentalBond, multiHit,
    perHitCount: perHitResults?.length,
    variableMultiHitDist,
  })

  const hitRate = resolveHitRate({
    defenderGlaiveRush,
    accuracy: moveRecord?.accuracy,
    isGravity,
    attackerItem,
  })
  const isAlwaysCrit = moveRecord?.alwaysCrit === true
  const critRate = isAlwaysCrit ? 1.0 : moveCritChance

  const isVariableMultiHit = multiHit?.type === 'variable'
  const variableCritSummary = isVariableMultiHit
    ? calcVariableMultiHitKoWithCrit(
        variableFirstRolls, variableFirstCritRolls, isForcedCrit ? 1.0 : moveCritChance,
        defenderMaxHp, variableMultiHitDist, variableRawRolls, variableRawCritRolls,
      )
    : null

  // 反動技（すてみタックル等）: 与ダメ乱数幅に沿った自傷反動ダメージを常時併記
  const recoilRate = recoilRateForMove(moveRecord, attackerAbility)
  const recoilRange = recoilRate !== undefined
    ? calcRecoilRange(displayMin, displayMax, recoilRate, defenderMaxHp)
    : null
  // 吸収技（ギガドレイン等）: 与ダメ乱数幅に沿った回復量を常時併記
  // おおきなねっこ所持時は回復量を1.3倍相当にブースト
  const drainRate = moveRecord?.drain
  const drainBoosted = attackerItem === 'おおきなねっこ'
  const drainRange = drainRate !== undefined && drainRate > 0
    ? calcDrainRange(displayMin, displayMax, drainRate, defenderMaxHp, drainBoosted)
    : null
  const attackerMaxHp = attackerBaseHp > 0 ? calculateHP(attackerBaseHp, attackerSpHp) : 0
  const avgNormal = meanRoll(displayEffectiveRolls)
  const avgCrit = meanRoll(displayEffectiveCritRolls)
  const expectedDmg = hitRate * (variableCritSummary?.expectedDmg
    ?? (critRate * avgCrit + (1 - critRate) * avgNormal))

  if (description && outcome) {
    const canAdd = outcome.kind !== 'noEffect' && !!result.damageRule
    const pill = outcome.kind === 'ohko' ? resolveKoVisual({ koProbability: outcome.hitChance }).pillClass
      : outcome.kind === 'rule' ? resolveKoVisual(result.koResult).pillClass : 'text-fg-muted'
    return <div className="space-y-1.5 rounded-md border border-edge bg-surface-2 p-2.5 text-xs tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="flex items-center gap-1 text-sm font-medium text-fg">
          {displayMoveType && <TypeBadge type={displayMoveType} size="sm" />}
          {moveName}
        </span>
        {description.value && <strong className="text-sm text-fg">{description.value}</strong>}
        <span className={pill}>{description.title}</span>
      </div>
      {outcome.kind === 'rule' && <div className="flex items-center gap-2 text-[11px] text-fg-muted">
        <DamageBar className="flex-1" percentMin={result.percentMin} percentMax={result.percentMax} koResult={result.koResult} />
        残HP {Math.max(0, outcome.targetHp - max)}/{defenderMaxHp}
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-fg-muted">
        <span>{description.hint}{outcome.kind === 'rule' && '　期待: ' + (max * hitRate).toFixed(1)}</span>
        {canAdd && <button className="h-8 rounded border border-accent-border bg-accent-bg px-2 text-xs text-accent sm:h-7"
          type="button" onClick={handleAddToAccum}>{added ? '✓ 加算済み' : '+ 加算'}{addedCount > 0 && ' (' + addedCount + ')'}</button>}
      </div>
    </div>
  }

  if (min === 0 && max === 0) {
    return (
      <div className="rounded-md border border-edge bg-surface-2 p-2.5">
        <div className="text-sm font-medium text-fg">{moveName}</div>
        <div className="mt-1 text-xs text-fg-muted">効果がない</div>
      </div>
    )
  }

  function handleAddToAccum() {
    const payload = buildRowAttackPayload({
      damageRule: result.damageRule, receivedDamage: result.receivedDamage,
      attackerName, moveName, isCritical, isParentalBond, isDisguiseIntact, isForcedCrit,
      hadMultiscale, multiHit, moveCritChance, variableMultiHitDist,
      rolls, rawRolls, effectiveRolls, critRollsBase, rawCritRollsBase, effectiveCritRolls,
      activeRawResult, rawCritResult: props.rawCritResult, defenderMaxHp,
      defenderGlaiveRush,
      perHitResults,
      critPerHitResults: props.critPerHitResults,
      weakArmorPerHitResults,
      weakArmorCritPerHitResults,
      weakArmorVariableRawRollsByHit,
      weakArmorVariableRawCritRollsByHit,
      // みがわり貫通（結果行のバッジと同じ resolveSubstituteBypass で解決）
      attackerAbility,
      shellSideArmPhysical: props.shellSideArmPhysical,
    })
    addEntry(payload)
    setAdded(true)
    if (addedTimer.current) clearTimeout(addedTimer.current)
    addedTimer.current = setTimeout(() => setAdded(false), 1200)
  }

  const koVisual = resolveKoVisual(displayKoResult)
  const critBadge = resolveCritBadge(isAlwaysCrit, critRate)

  return (
    <div className="rounded-md border border-edge bg-surface-2 p-2.5">
      {/* 1行目: タイプ + 技名 + バッジ / ダメージ + KO ピル */}
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <MoveBadges
          moveName={moveName}
          displayMoveType={displayMoveType}
          showPowerBadge={showPowerBadge}
          resolvedBasePower={resolvedBasePower}
          multiHit={multiHit}
          attackerAbility={attackerAbility}
          attackerItem={attackerItem}
          moveRecord={moveRecord}
          substituteBypass={substituteBypass}
          shellSideArmPhysical={props.shellSideArmPhysical}
          isParentalBond={isParentalBond}
        />
        <div className="flex shrink-0 flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5">
          <span className="text-base font-bold tabular-nums text-fg">{displayMin}〜{displayMax}</span>
          <span className="text-xs tabular-nums text-fg-muted">
            ({displayPercentMin.toFixed(1)}%〜{displayPercentMax.toFixed(1)}%)
          </span>
          <span className={`self-center ${koVisual.pillClass}`}>{koLabelText(displayKoResult, isVariableMultiHit && !isDisguiseIntact)}</span>
        </div>
      </div>

      {/* 2行目: HP バー + 残HP */}
      <div className="mt-1.5 flex items-center gap-2">
        <DamageBar
          className="min-w-0 flex-1"
          percentMin={displayPercentMin}
          percentMax={displayPercentMax}
          koResult={displayKoResult}
        />
        <span className="shrink-0 text-[11px] tabular-nums text-fg-muted">
          残HP {Math.max(0, defenderMaxHp - displayMax)}〜{Math.max(0, defenderMaxHp - displayMin)}/{defenderMaxHp}
        </span>
      </div>

      {/* ばけのかわ発動ライン */}
      {isDisguiseIntact && (
        <DisguiseLine label={disguiseLabel} flatDmg={disguiseFlatDmg} defenderMaxHp={defenderMaxHp} />
      )}

      {/* おやこあい内訳ライン（ばけのかわなし時のみ） */}
      {isParentalBond && !isDisguiseIntact && (
        <ParentalBondLine rolls={rolls} childRolls={childRollsArr} />
      )}

      {/* 反動ダメージライン（反動技のみ・常時表示） */}
      {recoilRange && recoilRate !== undefined && (
        <RecoilLine range={recoilRange} rate={recoilRate} attackerMaxHp={attackerMaxHp} />
      )}

      {/* 吸収回復ライン（吸収技のみ・常時表示） */}
      {drainRange && drainRate !== undefined && (
        <DrainLine range={drainRange} rate={drainRate} attackerMaxHp={attackerMaxHp} />
      )}

      {/* 3行目: 補足情報 + 操作 */}
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="min-w-0 text-[11px] tabular-nums text-fg-muted">
          期待:
          <span className="ml-0.5 font-semibold text-fg">{expectedDmg.toFixed(1)}</span>
          {hitRate < 1 && (
            <span className="ml-1">{Math.round(hitRate * 100)}%命中</span>
          )}
          {critBadge && <span className={`ml-1 font-semibold ${critBadge.cls}`}>{critBadge.text}</span>}
        </div>

        <RowActions
          moveName={moveName}
          moveRecord={moveRecord}
          multiHit={multiHit}
          isAlwaysCrit={isAlwaysCrit}
          isCritical={isCritical}
          onToggleCritical={() => setIsCritical(v => !v)}
          attackerAbility={attackerAbility}
          attackerRanks={attackerRanks}
          setAttackerRank={setAttackerRank}
          multiHitExpanded={multiHitExpanded}
          onToggleMultiHit={() => setMultiHitExpanded(v => !v)}
          rollsExpanded={rollsExpanded}
          onToggleRolls={() => setRollsExpanded(v => !v)}
          added={added}
          onAdd={handleAddToAccum}
          addedCount={addedCount}
        />
      </div>

      {/* 変動連続技 KO確率パネル */}
      {multiHitExpanded && multiHit?.type === 'variable' && (
        <div className="mt-2 rounded bg-surface-3 p-2">
          <VariableMultiHitPanel
            rolls={variableFirstRolls}
            rawRolls={rawRolls}
            defenderHp={defenderMaxHp}
            koHp={defenderMaxHp}
            hitRate={hitRate}
            dist={variableMultiHitDist}
            weakArmorRawRollsByHit={weakArmorVariableRawRollsByHit}
            critRolls={variableFirstCritRolls}
            rawCritRolls={rawCritRollsBase}
            weakArmorRawCritRollsByHit={weakArmorVariableRawCritRollsByHit}
            critChance={isForcedCrit ? 1.0 : moveCritChance}
          />
        </div>
      )}

      {/* 乱数展開 */}
      {rollsExpanded && (
        <RollsPanel
          isParentalBond={isParentalBond}
          isDisguiseIntact={isDisguiseIntact}
          multiHit={multiHit}
          displayEffectiveRolls={displayEffectiveRolls}
          perHitResults={perHitResults}
          rolls={rolls}
          childRolls={childRollsArr}
          defenderMaxHp={defenderMaxHp}
          pbExpanded={pbExpanded}
          onTogglePb={() => setPbExpanded(v => !v)}
        />
      )}
    </div>
  )
}
