import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import type { EventKind } from '@/presentation/store/progressionStore'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import { computeTurnRanges } from '@/domain/models/PassiveEffect'
import { buildPassiveSchedule, type AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import { collectEffectIds } from '@/domain/calculators/PassiveEffectPinning'
import { resolveGlaiveRushDoubling, glaiveRushScaleOf } from '@/domain/calculators/GlaiveRushState'
import { makeIsContactAttack } from '@/presentation/hooks/isContactAttack'
import { makeIsSheerForceAttack } from '@/presentation/hooks/isSheerForceAttack'
import { useEffectivePassiveEffects } from '@/presentation/hooks/useEffectivePassiveEffects'
import {
  useBattleSequence,
  BERRY_ROWS_START_KEY,
  BERRY_ROWS_TRAILING_KEY,
} from '@/presentation/hooks/useBattleSequence'
import { EventRow } from './EventRow'
import { AutoEffectGhostRow } from './AutoEffectGhostRow'
import { countAutoEffectItems } from './autoEffectCount'
import { ProgressionTabs } from './ProgressionTabs'
import { QuickAddBar } from './QuickAddBar'
import { HelpPopover } from './HelpPopover'
import { findInsertEventAction, type InsertEventCtx } from './eventInsertActions'

const EMPTY_IDS: ReadonlySet<string> = new Set<string>()

interface DamageProgressionPanelProps {
  defenderMaxHp: number
}

export function DamageProgressionPanel({ defenderMaxHp }: DamageProgressionPanelProps) {
  const events           = useProgressionStore(s => s.events)
  // manual = カタログで積んだ効果（固定化・クリアの対象）/ effective = 持ち物・状態異常からの導出込み（表示用）
  const { manual: passiveEffects, effective: effectivePassives } = useEffectivePassiveEffects()
  const defenderBerry    = useProgressionStore(s => s.defenderBerry)
  const attackerBerry    = useProgressionStore(s => s.attackerBerry)
  const attackerStartHp  = useProgressionStore(s => s.attackerStartHp)
  const defenderStartHp  = useProgressionStore(s => s.defenderStartHp)

  const setAttackUsages       = useProgressionStore(s => s.setAttackUsages)
  const removeEvent           = useProgressionStore(s => s.removeEvent)
  const moveEvent             = useProgressionStore(s => s.moveEvent)
  const addEventAfter         = useProgressionStore(s => s.addEventAfter)
  const updateEvent           = useProgressionStore(s => s.updateEvent)
  const setAttackerStartHp    = useProgressionStore(s => s.setAttackerStartHp)
  const setDefenderStartHp    = useProgressionStore(s => s.setDefenderStartHp)
  const pinPassive            = useProgressionStore(s => s.pinPassiveEffects)
  const pinAllPassive         = useProgressionStore(s => s.pinAllPassiveEffects)
  const clear                 = useProgressionStore(s => s.clear)

  // 攻撃側最大HP（痛み分け挿入の初期値・参考表示）
  const attackerBaseHp = useAttackerStore(s => s.baseStats.hp)
  const attackerSpHp   = useAttackerStore(s => s.sp.hp)
  const attackerMaxHp  = attackerBaseHp > 0 ? calculateHP(attackerBaseHp, attackerSpHp) : 0
  const attackerTypes  = useAttackerStore(s => s.types)
  const attackerGlaiveRush = useAttackerStore(s => s.glaiveRushVulnerable)
  const defenderGlaiveRush = useDefenderStore(s => s.glaiveRushVulnerable)
  const defenderTypes  = useDefenderStore(s => s.types)
  const attackerAbility = useAttackerStore(s => s.effectiveAbility)
  const defenderAbility = useDefenderStore(s => s.effectiveAbility)
  const attackerCanMega = useAttackerStore(s => s.canMega)
  const attackerAvailableMegas = useAttackerStore(s => s.availableMegas)
  const attackerMegaKey = useAttackerStore(s => s.megaKey)
  const defenderCanMega = useDefenderStore(s => s.canMega)
  const defenderAvailableMegas = useDefenderStore(s => s.availableMegas)
  const defenderMegaKey = useDefenderStore(s => s.megaKey)
  const defenderMoves  = useDefenderStore(s => s.moves)
  const defenderMoveOptions = defenderMoves.filter((m): m is string => !!m)

  const insertCtx: InsertEventCtx = {
    attackerCanMega,
    defenderCanMega,
    hasAttackerBerry: attackerBerry.amount > 0,
    hasDefenderBerry: defenderBerry.amount > 0,
  }
  // 自動行（常時効果・きのみ・みがわり）の表示切替。計算には影響しない（UI のみ）
  const [showAuto, setShowAuto] = useState(true)

  const hasEvents = events.length > 0
  const hasAnything = hasEvents || passiveEffects.length > 0
    || defenderBerry.amount > 0 || attackerBerry.amount > 0
  const turnRanges = useMemo(() => computeTurnRanges(events), [events])
  const turnRangeById = useMemo(() => {
    const map = new Map(turnRanges.map(r => [r.eventId, r] as const))
    return map
  }, [turnRanges])

  // きょけんとつげき後の自動補正（フックと同じ純粋関数。2D DP は再実行しない）
  const glaiveScales = useMemo(
    () => resolveGlaiveRushDoubling(events, {
      initialAttackerVulnerable: attackerGlaiveRush,
      initialDefenderVulnerable: defenderGlaiveRush,
    }),
    [events, attackerGlaiveRush, defenderGlaiveRush],
  )

  // 常時効果のゴースト行用スケジュール（純粋計算・シミュレーションは実行しない）
  const expansionCtx = useMemo(
    () => ({
      attackerMaxHp, defenderMaxHp, attackerTypes, defenderTypes,
      // ゴースト行・固定化もフックと同じ接触判定を使う（結果がずれないように）
      isContactAttack: makeIsContactAttack(events),
      isSheerForceAttack: makeIsSheerForceAttack(events, attackerAbility, defenderAbility),
    }),
    [attackerMaxHp, defenderMaxHp, attackerTypes, defenderTypes, events, attackerAbility, defenderAbility],
  )
  const passiveSchedule = useMemo(
    () => buildPassiveSchedule(events, effectivePassives, expansionCtx),
    [events, effectivePassives, expansionCtx],
  )
  // きのみ（オボン/混乱実）の発動行。発動はエンジン内の乱数依存なので、シミュレーション結果の
  // ステップ統計から「そのイベント中に発動した確率」として読み取り専用で表示する
  const { berryRowsByEventId, substituteRowsByEventId, resolved } = useBattleSequence()
  const incomingEffects = new Map(resolved.filter(r => r.incomingEffects).map(r => [r.event.id, r.incomingEffects]))
  const hasGhostRows =
    passiveSchedule.start.length > 0 ||
    passiveSchedule.trailing.length > 0 ||
    Object.keys(passiveSchedule.afterEvent).length > 0 ||
    Object.keys(berryRowsByEventId).length > 0 ||
    Object.keys(substituteRowsByEventId).length > 0

  // 挿入直後のハイライト。固定化は複数イベントを一度に挿入するため集合で持つ
  const [highlightedEventIds, setHighlightedEventIds] = useState<ReadonlySet<string>>(EMPTY_IDS)
  const previousEventIdsRef = useRef(events.map(ev => ev.id))

  useEffect(() => {
    const previousIds = previousEventIdsRef.current
    if (events.length > previousIds.length) {
      const previousSet = new Set(previousIds)
      const inserted = events.filter(ev => !previousSet.has(ev.id)).map(ev => ev.id)
      previousEventIdsRef.current = events.map(ev => ev.id)
      if (inserted.length === 0) return
      const insertedSet = new Set(inserted)
      setHighlightedEventIds(insertedSet)
      const timer = window.setTimeout(() => {
        setHighlightedEventIds(current => current === insertedSet ? EMPTY_IDS : current)
      }, 1200)
      return () => window.clearTimeout(timer)
    }
    previousEventIdsRef.current = events.map(ev => ev.id)
  }, [events])

  /**
   * ゴースト行の「イベント化」: その行に現れる常時効果を全ターン分の手動イベントへ変換する。
   * 持ち物・状態異常からの導出効果は対象外のため、手動効果が無い行ではボタンを出さない。
   */
  function pinHandler(items: AutoEventItem[]): (() => void) | undefined {
    const ids = collectEffectIds(items)
    if (ids.length === 0) return undefined
    return () => { pinPassive(ids, expansionCtx) }
  }

  function addAfter(kind: EventKind, targetId: string | null) {
    if (kind === 'painSplit') {
      addEventAfter(targetId, { kind: 'painSplit', attackerHp: attackerMaxHp })
    } else if (kind === 'incoming') {
      addEventAfter(targetId, { kind: 'incoming', moveName: null, crit: false })
    } else if (kind === 'defenderConst' || kind === 'attackerConst' || kind === 'defenderRecover' || kind === 'attackerRecover') {
      addEventAfter(targetId, { kind, amount: 0, source: 'manual' })
    }
  }

  function addSetupTurn(side: 'attacker' | 'defender', targetId: string | null) {
    addEventAfter(targetId, { kind: 'setupTurn', side })
  }

  function addRearmBerry(side: 'attacker' | 'defender', targetId: string | null) {
    addEventAfter(targetId, { kind: 'rearmBerry', side })
  }

  function addMegaEvolve(side: 'attacker' | 'defender', targetId: string | null) {
    const options = side === 'attacker' ? attackerAvailableMegas : defenderAvailableMegas
    const selected = side === 'attacker' ? attackerMegaKey : defenderMegaKey
    const megaKey = selected ?? options[0]?.key
    if (!megaKey) return
    addEventAfter(targetId, { kind: 'megaEvolve', side, megaKey })
  }

  /**
   * イベント挿入の単一情報源（INSERT_EVENT_ACTIONS）をディスパッチする。
   * タブ（末尾追加 = targetId null）と行内ポップオーバー（直後挿入 = targetId = 行の id）の
   * どちらもこの1関数を通す。
   */
  function handleInsertByKey(key: string, targetId: string | null) {
    const action = findInsertEventAction(key)
    if (!action) return
    const { dispatch } = action
    if (dispatch.type === 'event') {
      addAfter(dispatch.kind, targetId)
    } else if (dispatch.type === 'setupTurn') {
      addSetupTurn(dispatch.side, targetId)
    } else if (dispatch.type === 'megaEvolve') {
      addMegaEvolve(dispatch.side, targetId)
    } else if (dispatch.type === 'rearmBerry') {
      addRearmBerry(dispatch.side, targetId)
    } else if (dispatch.type === 'substitute') {
      addEventAfter(targetId, { kind: 'substitute', side: dispatch.side })
    }
  }

  /** 1スロット（開始時 / 各イベント直後 / 末尾）ぶんの自動効果を1行にまとめて描画 */
  function renderAutoSlot(
    passive: AutoEventItem[],
    berryKey: string,
    slotLabel?: string,
  ) {
    const berry = berryRowsByEventId[berryKey] ?? []
    const sub = substituteRowsByEventId[berryKey] ?? []
    if (!showAuto) return null
    return (
      <AutoEffectGhostRow
        passiveItems={passive}
        berryItems={berry}
        substituteItems={sub}
        onPin={pinHandler(passive)}
        slotLabel={slotLabel}
      />
    )
  }

  // 非表示時の「自動効果 N件適用中」用の件数（表示時と同じ項目数）
  const autoSlots: { passive: AutoEventItem[]; key: string }[] = [
    { passive: passiveSchedule.start, key: BERRY_ROWS_START_KEY },
    ...events.map(ev => ({ passive: passiveSchedule.afterEvent[ev.id] ?? [], key: ev.id })),
    { passive: passiveSchedule.trailing, key: BERRY_ROWS_TRAILING_KEY },
  ]
  const autoCount = autoSlots.reduce(
    (n, slot) => n + countAutoEffectItems(
      slot.passive,
      berryRowsByEventId[slot.key] ?? [],
      substituteRowsByEventId[slot.key] ?? [],
    ),
    0,
  )

  const startHpInputClass = 'input-base h-8 w-16 px-1 text-center font-mono text-xs tabular-nums sm:h-7'
  const headerButtonClass =
    'inline-flex h-8 items-center gap-1 rounded border px-2.5 text-xs font-medium transition-colors sm:h-7'

  return (
    <div className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-1.5">
          <h3 className="whitespace-nowrap text-xs font-semibold text-fg">イベント時系列</h3>
          <span
            aria-live="polite"
            className={hasEvents ? 'count-pill' : 'inline-flex items-center rounded-full border border-edge bg-surface-3 px-1.5 text-[11px] leading-[1.125rem] text-fg-muted tabular-nums'}
          >
            {events.length}件
          </span>
          <HelpPopover label="イベント時系列の使い方">
            <ul className="list-disc space-y-1.5 pl-4">
              <li>与ダメは各技の「+ 加算」から追加します。</li>
              <li>被ダメ・回復・定数ダメ・積みターンなどは下の「クイック追加」から末尾に、各行の「＋」からその行の直後に追加できます。</li>
              <li>薄い「自動」行は常時効果・きのみ・みがわりによる自動計算です。「イベント化」すると、常時設定を解除し、各ターンの手動イベント行に変換します。数値は変わりません。</li>
              <li>開始HPを入れると、その残りHPからシミュレーションを始めます（空欄 = 最大HP）。</li>
            </ul>
          </HelpPopover>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {/* 開始HP（常時表示） */}
          <div className="flex items-center gap-1.5 text-xs text-fg-muted">
            <span>開始HP</span>
            <span>攻</span>
            <input
              type="number"
              min={0}
              max={attackerMaxHp || undefined}
              placeholder={`${attackerMaxHp}`}
              value={attackerStartHp ?? ''}
              onChange={e => setAttackerStartHp(e.target.value === '' ? null : Number(e.target.value))}
              aria-label="攻撃側開始HP"
              className={startHpInputClass}
            />
            <span>防</span>
            <input
              type="number"
              min={0}
              max={defenderMaxHp || undefined}
              placeholder={`${defenderMaxHp}`}
              value={defenderStartHp ?? ''}
              onChange={e => setDefenderStartHp(e.target.value === '' ? null : Number(e.target.value))}
              aria-label="防御側開始HP"
              className={startHpInputClass}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAuto(v => !v)}
              aria-pressed={showAuto}
              className={`${headerButtonClass} border-edge bg-surface-3 text-fg-muted hover:border-accent-border hover:text-accent`}
            >
              自動行: {showAuto ? '表示' : '隠す'}
            </button>

            {passiveEffects.length > 0 && (
              <button
                type="button"
                onClick={() => pinAllPassive(expansionCtx)}
                className={`${headerButtonClass} border-edge bg-surface-3 text-fg-muted hover:border-accent-border hover:text-accent`}
              >
                <span aria-hidden="true">📌</span>
                <span>すべてイベント化</span>
              </button>
            )}

            {hasAnything && (
              <button
                type="button"
                onClick={clear}
                className={`${headerButtonClass} border-edge bg-surface-3 text-fg-muted hover:border-danger-2 hover:text-danger-2`}
              >
                <span aria-hidden="true">✕</span>
                <span>全クリア</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* イベント一覧: 手動イベントが主役、自動効果は控えめな1行 */}
      {hasEvents || hasGhostRows ? (
        <div className="space-y-1">
          {!showAuto && autoCount > 0 && (
            <div className="flex items-center gap-2 text-[11px] text-fg-muted">
              <span>自動効果 {autoCount}件適用中</span>
              <button
                type="button"
                onClick={() => setShowAuto(true)}
                className="rounded px-1 text-accent underline-offset-2 hover:underline"
              >
                表示
              </button>
            </div>
          )}
          {renderAutoSlot(passiveSchedule.start, BERRY_ROWS_START_KEY, '開始時')}
          {events.map((ev, idx) => (
            <Fragment key={ev.id}>
              <EventRow
                ev={ev}
                resolved={resolved.find(r => r.event.id === ev.id)}
                incomingEffects={incomingEffects.get(ev.id)}
                idx={idx}
                total={events.length}
                isHighlighted={highlightedEventIds.has(ev.id)}
                turnRange={turnRangeById.get(ev.id)}
                insertCtx={insertCtx}
                attackerMaxHp={attackerMaxHp}
                defenderMaxHp={defenderMaxHp}
                defenderMoveOptions={defenderMoveOptions}
                attackerMegaOptions={attackerAvailableMegas}
                defenderMegaOptions={defenderAvailableMegas}
                onSetAttackUsages={setAttackUsages}
                onRemove={() => removeEvent(ev.id)}
                onMoveUp={() => moveEvent(ev.id, -1)}
                onMoveDown={() => moveEvent(ev.id, 1)}
                onInsertAfter={key => handleInsertByKey(key, ev.id)}
                onUpdate={patch => updateEvent(ev.id, patch)}
                glaiveRush={glaiveRushScaleOf(glaiveScales, ev.id)}
              />
              {renderAutoSlot(passiveSchedule.afterEvent[ev.id] ?? [], ev.id)}
            </Fragment>
          ))}
          {renderAutoSlot(passiveSchedule.trailing, BERRY_ROWS_TRAILING_KEY, '末尾')}
        </div>
      ) : (
        <div className="rounded-md border border-dashed border-edge px-3 py-2.5 text-center text-xs text-fg-muted">
          技一覧の「+ 加算」または下の「クイック追加」から時系列を作成できます
        </div>
      )}

      <QuickAddBar ctx={insertCtx} onSelect={key => handleInsertByKey(key, null)} />

      {/* 継続ルール（常時効果・きのみ）の設定 */}
      <ProgressionTabs defenderMaxHp={defenderMaxHp} attackerMaxHp={attackerMaxHp} />
    </div>
  )
}
