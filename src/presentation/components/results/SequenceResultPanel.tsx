import type { BattleSequenceResult, SeqStepResult } from '@/domain/calculators/BattleSequenceCalc'
import { useState } from 'react'
import { resolveKoVisual } from '@/presentation/utils/koColor'
import { substituteBadgeText } from './substituteGhostText'

const BERRY_EPS = 0.0005

/** ステップ行のきのみ発動バッジ（🍒防 73% / 🍒攻 100%） */
function berryBadges(step: SeqStepResult): { key: string; text: string; longText: string; title: string }[] {
  if (!step.berry) return []
  const out: { key: string; text: string; longText: string; title: string }[] = []
  const sides = [
    ['defender', '防', step.berry.defender],
    ['attacker', '攻', step.berry.attacker],
  ] as const
  for (const [key, short, stats] of sides) {
    if (stats.triggerProb <= BERRY_EPS) continue
    const pct = stats.triggerProb >= 1 - BERRY_EPS ? '100' : (stats.triggerProb * 100).toFixed(0)
    const cud = stats.cudProb > BERRY_EPS ? `（うち はんすう再回復 ${(stats.cudProb * 100).toFixed(1)}%）` : ''
    out.push({
      key,
      text: `🍒${short} ${pct}%`,
      longText: `🍒 ${short === '防' ? '防御側' : '攻撃側'} ${pct}%`,
      title: `${short === '防' ? '防御側' : '攻撃側'}のきのみがこのステップで発動した確率 ${(stats.triggerProb * 100).toFixed(1)}%${cud} / 期待回復 ${stats.healExpected.toFixed(1)}`,
    })
  }
  return out
}

/** ステップ行のみがわりバッジ（🛡防 残3〜18 / 🛡防 破壊63%） */
function substituteBadges(step: SeqStepResult): { key: string; text: string; longText: string }[] {
  if (!step.substitute) return []
  const out: { key: string; text: string; longText: string }[] = []
  for (const side of ['defender', 'attacker'] as const) {
    const text = substituteBadgeText(step.substitute[side], side)
    if (text) out.push({ key: side, text, longText: `🛡 みがわり（${side === 'attacker' ? '攻撃側' : '防御側'}）${text.replace(/^🛡[攻防]\s*/, '')}` })
  }
  return out
}

function hpRange(dist: Map<number, number>): { min: number; max: number } | null {
  if (dist.size === 0) return null
  let min = Infinity, max = -Infinity
  for (const hp of dist.keys()) {
    if (hp < min) min = hp
    if (hp > max) max = hp
  }
  return { min, max }
}

const EPS = 1e-9
const COLLAPSE_THRESHOLD = 6
const SUB_TITLE = 'みがわり（身代わり）の状態: 残HPは身代わりが残っているマスでの範囲、破壊はこのステップで壊れた確率'

function pct(p: number): string {
  return p >= 1 - EPS ? '100%' : `${(p * 100).toFixed(1)}%`
}

function rangeText(r: { min: number; max: number } | null): string {
  if (!r) return '−'
  return r.min === r.max ? String(r.min) : `${r.min}〜${r.max}`
}

interface SequenceResultPanelProps {
  seqResult: BattleSequenceResult | null
  attackerName: string
  defenderName: string
}

export function SequenceResultPanel({ seqResult, attackerName, defenderName }: SequenceResultPanelProps) {
  const [expanded, setExpanded] = useState(false)
  if (!seqResult) return null

  const steps = seqResult.steps
  const last = steps[steps.length - 1]
  const koVisual = resolveKoVisual({ koProbability: seqResult.defenderKoProb })
  const certain = seqResult.defenderKoProb >= 1 - EPS
  const aName = attackerName || '攻'
  const dName = defenderName || '防'

  const secondary = [
    { label: '攻撃側生存', value: seqResult.attackerSurviveProb, cls: 'text-success' },
    { label: '攻撃側瀕死', value: seqResult.attackerFaintProb, cls: 'text-warning' },
    { label: '両者生存', value: seqResult.bothAliveProb, cls: 'text-fg' },
    ...(seqResult.bothFaintProb > 0
      ? [{ label: '両者瀕死', value: seqResult.bothFaintProb, cls: 'text-danger-2' }]
      : []),
  ]

  const berrySummaryParts = ([
    ['防御側', seqResult.berrySummary?.defender],
    ['攻撃側', seqResult.berrySummary?.attacker],
  ] as const).flatMap(([label, sum]) =>
    sum ? [`${label} 期待発動 ${sum.expectedTriggers.toFixed(2)}回 / 期待回復 ${sum.healExpected.toFixed(1)}`] : [],
  )
  const finalSub = last ? substituteBadges(last) : []
  const hasKpi3 = berrySummaryParts.length > 0 || finalSub.length > 0

  const collapsible = steps.length > COLLAPSE_THRESHOLD
  const visible = steps
    .map((s, i) => ({ s, i }))
    .filter(({ i }) => !collapsible || expanded || i < 2 || i >= steps.length - 3)

  return (
    <div className="space-y-3">
      {/* 階層1: KPI */}
      <div className="grid grid-cols-2 gap-2" data-testid="sequence-kpis">
        <div className="col-span-2 rounded border border-edge bg-surface-2 p-2.5" data-testid="kpi-ko">
          <div className="text-[11px] font-medium text-fg-muted">最終撃破率（防御側撃破）</div>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
            <span className={`text-lg font-bold tabular-nums ${koVisual.textClass}`}>{pct(seqResult.defenderKoProb)}</span>
            {certain && <span className={`text-xs font-bold ${koVisual.textClass}`}>確定撃破</span>}
          </div>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-4">
            {secondary.map(o => (
              <div key={o.label} className="flex items-baseline justify-between gap-1 sm:block">
                <dt className="text-[11px] text-fg-muted">{o.label}</dt>
                <dd className={`text-xs font-semibold tabular-nums ${o.cls}`}>{pct(o.value)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className={`rounded border border-edge bg-surface-2 p-2.5 ${hasKpi3 ? '' : 'col-span-2'}`} data-testid="kpi-hp">
          <div className="text-[11px] font-medium text-fg-muted">最終残HP（両者生存時）</div>
          <div className="mt-0.5 space-y-0.5 text-xs tabular-nums text-fg">
            <div><span className="text-fg-muted">{dName}: </span><span className="font-semibold">{rangeText(last ? hpRange(last.defenderHpDist) : null)}</span></div>
            <div><span className="text-fg-muted">{aName}: </span><span className="font-semibold">{rangeText(last ? hpRange(last.attackerHpDist) : null)}</span></div>
          </div>
        </div>

        {hasKpi3 && (
          <div className="rounded border border-edge bg-surface-2 p-2.5" data-testid="kpi-triggers">
            <div className="text-[11px] font-medium text-fg-muted">発動イベント</div>
            <div className="mt-0.5 space-y-0.5 text-[11px] text-fg">
              {berrySummaryParts.length > 0 && (
                <div aria-label="きのみの発動統計">🍒 きのみ: {berrySummaryParts.join(' · ')}</div>
              )}
              {finalSub.map(b => (
                <div key={b.key} className="text-accent">{b.longText}</div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 階層2: ステップ別 — md 以上はテーブル */}
      <div className="hidden overflow-hidden rounded border border-edge md:block">
        <table className="w-full table-fixed text-xs">
          <thead>
            <tr className="border-b border-edge bg-surface-2 text-fg-muted">
              <th className="px-2 py-1.5 text-left text-[11px] font-medium">ステップ</th>
              <th className="w-24 px-2 py-1.5 text-right text-[11px] font-medium">{dName}残HP</th>
              <th className="w-24 px-2 py-1.5 text-right text-[11px] font-medium">{aName}残HP</th>
              <th className="w-28 px-2 py-1.5 text-right text-[11px] font-medium">撃破・瀕死</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ s, i }) => {
              const berries = berryBadges(s)
              const subs = substituteBadges(s)
              const ko = resolveKoVisual({ koProbability: s.koProb })
              return (
                <tr key={i} className="border-b border-edge last:border-b-0 align-top">
                  <td className="px-2 py-1.5">
                    <div className="text-fg">
                      <span className="mr-1.5 tabular-nums text-fg-muted">{i + 1}</span>
                      {s.label}
                    </div>
                    {(berries.length > 0 || subs.length > 0) && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {berries.map(b => (
                          <span key={b.key} title={b.title} className="whitespace-nowrap rounded border border-edge px-1 text-[11px] text-success">{b.text}</span>
                        ))}
                        {subs.map(b => (
                          <span key={`sub-${b.key}`} title={SUB_TITLE} className="whitespace-nowrap rounded border border-edge px-1 text-[11px] text-accent">{b.text}</span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-fg">{rangeText(hpRange(s.defenderHpDist))}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-fg">{rangeText(hpRange(s.attackerHpDist))}</td>
                  <td className="px-2 py-1.5 text-right">
                    <div className={`text-xs font-bold tabular-nums ${ko.textClass}`}>撃破 {pct(s.koProb)}</div>
                    <div className="text-[11px] tabular-nums text-warning">瀕死 {pct(s.faintProb)}</div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* md 未満はカードリスト */}
      <ul className="space-y-2 md:hidden" data-testid="sequence-step-cards">
        {visible.map(({ s, i }) => {
          const berries = berryBadges(s)
          const subs = substituteBadges(s)
          const ko = resolveKoVisual({ koProbability: s.koProb })
          return (
            <li key={i} className="rounded border border-edge bg-surface-2 p-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 text-xs font-medium text-fg">
                  <span className="mr-1 tabular-nums text-fg-muted">{i + 1}</span>
                  {s.label}
                </div>
                <div className="flex flex-shrink-0 flex-wrap justify-end gap-1">
                  <span className={ko.pillClass}>撃破 {pct(s.koProb)}</span>
                  <span className="inline-flex items-center whitespace-nowrap rounded border border-transparent px-1.5 py-0.5 text-xs leading-4 tabular-nums text-warning">瀕死 {pct(s.faintProb)}</span>
                </div>
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-fg-muted">
                {dName}残HP <span className="text-fg">{rangeText(hpRange(s.defenderHpDist))}</span>
                <span className="mx-1.5">/</span>
                {aName}残HP <span className="text-fg">{rangeText(hpRange(s.attackerHpDist))}</span>
              </div>
              {(berries.length > 0 || subs.length > 0) && (
                <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                  {berries.map(b => (
                    <span key={b.key} title={b.title} className="whitespace-nowrap rounded border border-edge px-1 text-success">{b.longText}</span>
                  ))}
                  {subs.map(b => (
                    <span key={`sub-${b.key}`} title={SUB_TITLE} className="whitespace-nowrap rounded border border-edge px-1 text-accent">{b.longText}</span>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          className="h-8 rounded border border-edge bg-surface-3 px-3 text-xs text-fg-muted transition-colors hover:text-fg sm:h-7"
        >
          {expanded ? '中間ステップを折りたたむ ▴' : `全${steps.length}ステップを表示 ▾`}
        </button>
      )}

      <p className="text-[11px] leading-relaxed text-fg-muted">
        ※ 防御側撃破・攻撃側瀕死・両者生存が最終結果の内訳です。両者瀕死（反動同時死）は撃破・瀕死の両方に計上されます。残HPは両者が生存する場合の範囲です。被ダメ技の吸収・反動は防御側のHPに反映されます。
      </p>
    </div>
  )
}
