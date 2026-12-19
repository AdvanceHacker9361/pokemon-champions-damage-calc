import { useState } from 'react'
import { autoItemName, type AutoEventItem } from '@/domain/calculators/PassiveEffectExpansion'
import type { BerryGhostItem, SubstituteGhostItem } from '@/presentation/hooks/useBattleSequence'
import { berryItemDetails, berryItemText } from './berryGhostText'
import { substituteItemTexts } from './substituteGhostText'
import { countAutoEffectItems } from './autoEffectCount'

/** 適用タイミングの見出し（開始時 / T2末 / T2攻撃後） */
function whenLabel(item: AutoEventItem): string {
  if (item.turn === 0) return '開始時'
  return item.timing === 'perAttack' ? `T${item.turn}攻撃後` : `T${item.turn}末`
}

/** 1項目分の表示（例: `すなあらし 防−11` / `いのちのたま（持ち物） 攻−10`） */
function passiveItemText(item: AutoEventItem): string {
  const name = autoItemName(item)
  if (item.kind === 'leechSeed') {
    return item.side === 'defender'
      ? `${name} 防−${item.amount} → 攻+${item.amount}`
      : `${name} 攻−${item.amount} → 防+${item.amount}`
  }
  const who = item.side === 'attacker' ? '攻' : '防'
  const sign = item.kind === 'recover' ? '+' : '−'
  return `${name} ${who}${sign}${item.amount}`
}

export interface AutoEffectGhostRowProps {
  /** 常時効果（手動 + 持ち物・状態異常からの導出）の自動展開項目 */
  passiveItems: AutoEventItem[]
  /** きのみの発動（発動確率・期待回復） */
  berryItems: BerryGhostItem[]
  /** みがわりの作成/失敗・被弾・破壊・貫通 */
  substituteItems: SubstituteGhostItem[]
  /**
   * 「イベント化」ボタンのハンドラ。passiveItems に現れる常時効果を全ターン分の手動イベントへ
   * 変換する。未指定ならボタンを描画しない（持ち物・状態異常からの自動分だけの行など）。
   */
  onPin?: () => void
  /** 開始時・末尾など、passiveItems が無い位置の見出し */
  slotLabel?: string
}

function Chips({ chips }: { chips: { key: string; node: React.ReactNode }[] }) {
  return (
    <>
      {chips.map((chip, i) => (
        <span key={chip.key} className="inline-flex flex-wrap items-baseline">
          {i > 0 && <span aria-hidden="true" className="mr-1 text-fg-subtle">・</span>}
          {chip.node}
        </span>
      ))}
    </>
  )
}

/**
 * 自動効果（常時効果・きのみ・みがわり）を1スロット1行にまとめた読み取り専用ゴースト行（V5.0.0）。
 * 手動イベントカードより左を一段インデントし、控えめな文字色で脇役として描画する。
 * すべての項目が空なら null。「イベント化」は onPin があるときだけ表示する（「即時」は廃止）。
 */
export function AutoEffectGhostRow({
  passiveItems, berryItems, substituteItems, onPin, slotLabel,
}: AutoEffectGhostRowProps) {
  const [openDetail, setOpenDetail] = useState(false)

  const total = countAutoEffectItems(passiveItems, berryItems, substituteItems)
  if (total === 0) return null

  // 同じタイミングの常時効果を1グループにまとめる
  const passiveGroups: { key: string; when: string; items: AutoEventItem[] }[] = []
  for (const item of passiveItems) {
    const when = whenLabel(item)
    const last = passiveGroups[passiveGroups.length - 1]
    if (last && last.when === when) last.items.push(item)
    else passiveGroups.push({ key: `${when}-${passiveGroups.length}`, when, items: [item] })
  }

  const showStepBerry = new Set(berryItems.map(i => i.stepLabel)).size > 1
  const substituteLines = substituteItems.flatMap((item, i) =>
    substituteItemTexts(item).map((text, j) => ({ key: `${item.side}-${i}-${j}`, text, step: item.stepLabel })),
  )
  const showStepSub = new Set(substituteItems.map(i => i.stepLabel)).size > 1
  const hasDetail = berryItems.some(item => berryItemDetails(item).length > 0)

  return (
    <div
      aria-label="自動適用"
      className="flex items-start gap-2 border-l-2 border-edge py-0.5 pl-3 ml-3 sm:ml-4"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-5 text-fg-muted">
        <span className="flex-shrink-0 rounded border border-edge px-1 text-[11px] text-fg-subtle">自動</span>
        {slotLabel && passiveGroups.length === 0 && (
          <span className="font-mono text-fg-subtle">{slotLabel}:</span>
        )}

        {passiveGroups.map(group => (
          <span key={group.key} className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1">
            <span className="font-mono tabular-nums text-fg-subtle">{group.when}:</span>
            <Chips
              chips={group.items.map((item, i) => ({
                key: `${item.effectId}-${i}`,
                node: <span>{passiveItemText(item)}</span>,
              }))}
            />
          </span>
        ))}

        {berryItems.length > 0 && (
          <span role="group" aria-label="きのみ発動" className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1">
            <Chips
              chips={berryItems.map((item, i) => ({
                key: `${item.side}-${i}`,
                node: (
                  <span className="inline-flex flex-wrap items-baseline gap-x-1">
                    <span>{berryItemText(item)}</span>
                    {openDetail && berryItemDetails(item).length > 0 && (
                      <span className="text-fg-subtle">（{berryItemDetails(item).join('・')}）</span>
                    )}
                    {showStepBerry && <span className="text-fg-subtle">@ {item.stepLabel}</span>}
                  </span>
                ),
              }))}
            />
          </span>
        )}

        {substituteLines.length > 0 && (
          <span role="group" aria-label="みがわり" className="inline-flex min-w-0 flex-wrap items-baseline gap-x-1">
            <Chips
              chips={substituteLines.map(line => ({
                key: line.key,
                node: (
                  <span className="inline-flex flex-wrap items-baseline gap-x-1">
                    <span>{line.text}</span>
                    {showStepSub && <span className="text-fg-subtle">@ {line.step}</span>}
                  </span>
                ),
              }))}
            />
          </span>
        )}

        {hasDetail && (
          <button
            type="button"
            onClick={() => setOpenDetail(v => !v)}
            aria-pressed={openDetail}
            className="flex-shrink-0 rounded px-1 text-[11px] text-accent underline-offset-2 hover:underline"
          >
            {openDetail ? '詳細を隠す' : '詳細'}
          </button>
        )}
      </div>

      {onPin && (
        <button
          type="button"
          onClick={onPin}
          className="h-7 flex-shrink-0 whitespace-nowrap rounded border border-edge bg-surface-3 px-2 text-[11px] text-fg-muted transition-colors hover:border-accent-border hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-border"
        >
          イベント化
        </button>
      )}
    </div>
  )
}
