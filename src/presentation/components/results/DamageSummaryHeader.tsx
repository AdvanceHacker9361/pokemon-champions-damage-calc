import { useMemo } from 'react'
import { useResultStore } from '@/presentation/store/resultStore'
import { useProgressionStore, type ProgressionEvent } from '@/presentation/store/progressionStore'
import { useAccumulatedDamage } from '@/presentation/hooks/useAccumulatedDamage'
import { useDefenderMaxHp } from '@/presentation/hooks/useDefenderMaxHp'
import { useMediaQuery } from '@/presentation/hooks/useMediaQuery'
import { jumpToElement } from '@/presentation/hooks/jumpToElement'
import { computeMoveDisplaySummary } from '@/presentation/hooks/computeMoveDisplaySummary'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'
import { resolveKoVisual, koLabelText } from '@/presentation/utils/koColor'
import { DamageBar } from './DamageBar'

/** 累積確率の表示文字列（確定KO / 倒せない / XX.X%） */
function probText(p: number): string {
  if (p >= 1.0) return '確定KO'
  if (p <= 0) return '倒せない'
  return `${(p * 100).toFixed(1)}%`
}

/** 経路ブレッドクラム用の短いイベント名。表示しないイベント（自動展開分）は null */
function eventChipLabel(e: ProgressionEvent): string | null {
  switch (e.kind) {
    case 'attack': return `${e.moveName ?? e.label}${e.usages > 1 ? `×${e.usages}` : ''}`
    case 'incoming': return `被:${e.moveName ?? '被ダメ'}`
    case 'painSplit': return '痛み分け'
    case 'setupTurn': return e.label ?? '積み'
    case 'substitute': return 'みがわり'
    case 'megaEvolve': return 'メガ'
    case 'rearmBerry': return 'リサイクル'
    case 'leechSeed': return e.label ?? 'やどりぎ'
    case 'defenderConst':
    case 'attackerConst':
      return e.source === 'background' ? null : (e.label ?? '定数ダメ')
    case 'defenderRecover':
    case 'attackerRecover':
      return e.source === 'background' ? null : (e.label ?? '回復')
  }
}

/** 最大ダメージ技（技別行と同じ表示ロジックで実効ダメージを算出して選ぶ） */
function useStrongestMove() {
  const results = useResultStore(s => s.results)
  const attackerAbility = useAttackerStore(s => s.effectiveAbility)
  const attackerItem = useAttackerStore(s => s.itemName)
  const defenderAbility = useDefenderStore(s => s.effectiveAbility)
  const defenderAbilityActivated = useDefenderStore(s => s.abilityActivated)

  return useMemo(() => {
    // 技別行（DamageResultRow）と同じ表示ロジックで実効ダメージを算出してから
    // 最大の技を選ぶ。素の result.max ではばけのかわ・おやこあい等が反映されない
    const isParentalBond = attackerAbility === 'おやこあい'
    const isDisguiseIntact = defenderAbility === 'ばけのかわ' && defenderAbilityActivated
    const variableMultiHitDist = getVariableMultiHitDist(attackerAbility, attackerItem)
    const eligible = results.filter(r => r.result.max > 0 && r.outcome?.kind !== 'ohko')
    const summaries = (eligible.length ? eligible : results.filter(r => r.outcome?.kind === 'ohko')).map(r => ({
      outcome: r.outcome,
      moveName: r.moveName,
      summary: computeMoveDisplaySummary({
        result: r.result,
        rawResult: r.rawResult,
        perHitResults: r.perHitResults,
        weakArmorPerHitResults: r.weakArmorPerHitResults,
        weakArmorVariableRawResults: r.weakArmorVariableRawResults,
        multiHit: r.moveName === 'ふくろだたき' && r.perHitResults
          ? { type: 'escalating', powers: r.perHitResults.map(h => h.basePower) }
          : MoveRepository.findByName(r.moveName)?.multiHit,
        isParentalBond: isParentalBond && !r.result.damageRule && r.moveName !== 'ふくろだたき',
        isDisguiseIntact: isDisguiseIntact && !r.result.damageRule,
        variableMultiHitDist,
      }),
    }))
    return summaries.length > 0
      ? summaries.reduce((best, current) => current.summary.max > best.summary.max ? current : best)
      : null
  }, [results, attackerAbility, attackerItem, defenderAbility, defenderAbilityActivated])
}

/** 累積の有無・合計・KO 判定をまとめた共有データ */
function useSummaryData() {
  const defenderMaxHp = useDefenderMaxHp()
  const accum = useAccumulatedDamage(defenderMaxHp)
  const events = useProgressionStore(s => s.events)
  const passiveCount = useProgressionStore(s => s.passiveEffects.length)
  const strongest = useStrongestMove()
  return { defenderMaxHp, accum, events, passiveCount, strongest }
}

// ───────────────────────────── デスクトップ ─────────────────────────────

function DesktopBarBody() {
  const { defenderMaxHp, accum, events, passiveCount } = useSummaryData()
  if (!accum.hasAnything) return null

  const chips = events
    .map(eventChipLabel)
    .filter((c): c is string => c !== null)
  if (passiveCount > 0) chips.push(`常時効果${passiveCount}`)
  const MAX_CHIPS = 5
  const shown = chips.slice(0, MAX_CHIPS)
  const overflow = chips.length - shown.length

  const koVisual = resolveKoVisual({ koProbability: accum.combinedProb })
  const critAffects = Math.abs(accum.combinedProbWithCrit - accum.combinedProb) > 1e-6
  const remainMin = Math.max(0, defenderMaxHp - accum.totalMax)
  const remainMax = Math.max(0, defenderMaxHp - accum.totalMin)

  return (
    <section
      role="region"
      aria-label="累積ダメージサマリー"
      className="flow-summary hidden min-w-0 rounded-lg border border-edge bg-surface-1 px-3 py-2 lg:block"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        {/* 左: 件数 + 経路 */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="count-pill shrink-0 text-xs">累積 {events.length}件</span>
          <ol className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-fg-muted" aria-label="累積の経路">
            {shown.map((c, i) => (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true" className="text-fg-subtle">→</span>}
                <span className="max-w-[9rem] truncate rounded bg-surface-3 px-1.5 py-0.5 text-fg">{c}</span>
              </li>
            ))}
            {overflow > 0 && (
              <li className="rounded bg-surface-3 px-1.5 py-0.5 tabular-nums" aria-label={`ほか${overflow}件`}>+{overflow}</li>
            )}
          </ol>
        </div>

        {/* 右: 合計・バー・KO・操作 */}
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          <span className="text-sm font-bold tabular-nums text-fg">
            {accum.totalMin}〜{accum.totalMax}
          </span>
          <span className="text-xs tabular-nums text-fg-muted">
            ({accum.totalMinPct.toFixed(1)}〜{accum.totalMaxPct.toFixed(1)}%)
          </span>
          <span className="text-[11px] tabular-nums text-fg-muted">
            残HP {remainMin}〜{remainMax}/{defenderMaxHp}
          </span>
          <DamageBar
            className="w-40"
            percentMin={accum.totalMinPct}
            percentMax={accum.totalMaxPct}
            koResult={accum.accumKoResult}
          />
          <span className="text-[11px] text-fg-muted">撃破率</span>
          <span className={koVisual.pillClass} aria-label={`累積の撃破判定 ${probText(accum.combinedProb)}`}>
            {probText(accum.combinedProb)}
          </span>
          {events.some(e => e.kind === 'attack' && e.damageRule?.type === 'ohko') &&
            <span className="text-[11px] text-fg-muted">一撃必殺は命中率込み</span>}
          {critAffects && (
            <span className="whitespace-nowrap text-xs tabular-nums text-warning">
              急所込み <span className="font-bold">{probText(accum.combinedProbWithCrit)}</span>
              <span className="ml-1 text-[11px] text-fg-muted">（急所率で混合）</span>
            </span>
          )}
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => jumpToElement('damage-progression')}
              className="h-7 rounded bg-surface-3 px-2 text-xs text-fg-muted transition-colors hover:text-fg"
            >
              時系列を編集 ↓
            </button>
            <button
              type="button"
              onClick={() => useProgressionStore.getState().clear()}
              className="h-7 rounded bg-surface-3 px-2 text-xs text-fg-muted transition-colors hover:text-danger-1"
            >
              クリア
            </button>
          </span>
        </div>
      </div>
    </section>
  )
}

/** デスクトップ用の統合サマリーバー。累積が無いときは何も描画しない */
export function DamageSummaryBar() {
  // モバイルでは重い累積計算ごと描画しない（matchMedia が無い環境は描画する）
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  if (isDesktop === false) return null
  return <DesktopBarBody />
}

// ───────────────────────────── モバイル ─────────────────────────────

const jumpBtn =
  'h-8 min-w-[2.25rem] shrink-0 rounded bg-surface-3 px-2 text-xs text-fg-muted transition-colors hover:text-fg'

function MobileBarBody({ onSwap }: { onSwap: () => void }) {
  const { accum, events, strongest } = useSummaryData()

  let main: React.ReactNode
  let jump: React.ReactNode = null
  if (accum.hasAnything) {
    const v = resolveKoVisual({ koProbability: accum.combinedProb })
    main = (
      <>
        <span className="shrink-0 text-[11px] text-fg-muted">
          {events.some(e => e.kind === 'attack' && e.damageRule?.type === 'ohko')
            ? '一撃必殺は命中率込み' : '累積(' + events.length + '件):'}
        </span>
        <span className="shrink-0 text-sm font-bold tabular-nums text-fg">{accum.totalMin}〜{accum.totalMax}</span>
        <span className={`shrink-0 ${v.pillClass}`}>{probText(accum.combinedProb)}</span>
      </>
    )
    jump = (
      <button type="button" className={jumpBtn} aria-label="進行へ↓" onClick={() => jumpToElement('damage-progression')}>
        <span className="hidden min-[420px]:inline">進行へ</span>↓
      </button>
    )
  } else if (strongest) {
    const v = resolveKoVisual(strongest.summary.koResult)
    main = strongest.outcome?.kind === 'ohko'
      ? <span className="text-xs text-fg">命中時 確定1発・撃破率{strongest.outcome.hitChance * 100}%</span>
      : (
      <>
        <span className="shrink-0 text-xs text-fg-muted">最大:</span>
        <span className="min-w-[2.5rem] flex-1 truncate text-xs font-medium text-fg">{strongest.moveName}</span>
        <span className="shrink-0 text-sm font-bold tabular-nums text-fg">
          {strongest.summary.min}{strongest.outcome?.kind !== 'rule' && '〜' + strongest.summary.max}
        </span>
        <span className={`shrink-0 ${v.pillClass}`}>{
          strongest.outcome?.kind === 'rule' && strongest.summary.koResult.type === 'no-ko'
            ? '1発では倒せない' : koLabelText(strongest.summary.koResult, !!strongest.summary.variableSummary && strongest.summary.disguiseFlatDmg === 0)}</span>
      </>
    )
    jump = (
      <button type="button" className={jumpBtn} aria-label="結果へ↓" onClick={() => jumpToElement('damage-results')}>
        <span className="hidden min-[420px]:inline">結果へ</span>↓
      </button>
    )
  } else {
    main = <span className="text-xs text-fg-muted">技を選ぶと最大ダメージが表示されます</span>
  }

  return (
    <section
      role="region"
      aria-label="クイック結果バー"
      className="flex min-w-0 items-center gap-1.5 border-b border-edge bg-surface-1 px-2 py-1.5"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">{main}</div>
      {jump}
      <button
        type="button"
        onClick={onSwap}
        className={jumpBtn}
        aria-label="攻守交代"
        title="攻撃側と防御側を入れ替え"
      >
        ⇆<span className="hidden min-[420px]:inline"> 交代</span>
      </button>
    </section>
  )
}

/** モバイル用の常時表示クイックバー（Sticky は呼び出し側ラッパー `.flow-summary-mobile`） */
export function MobileQuickSummaryBar({ onSwap }: { onSwap: () => void }) {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  if (isDesktop === true) return null
  return <MobileBarBody onSwap={onSwap} />
}

/** 後方互換: 旧名（デスクトップの統合サマリーバー） */
export const DamageSummaryHeader = DamageSummaryBar
