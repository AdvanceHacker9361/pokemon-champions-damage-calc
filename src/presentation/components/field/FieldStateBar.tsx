import { useState } from 'react'
import { useFieldStore } from '@/presentation/store/fieldStore'
import type { Weather, TerrainField } from '@/domain/models/Pokemon'

const WEATHERS: { value: Weather; label: string }[] = [
  { value: null,        label: 'なし' },
  { value: 'はれ',      label: 'はれ' },
  { value: 'あめ',      label: 'あめ' },
  { value: 'すなあらし', label: 'すな' },
  { value: 'ゆき',      label: 'ゆき' },
]

const TERRAINS: { value: TerrainField; label: string }[] = [
  { value: null,      label: 'なし' },
  { value: 'エレキ',  label: 'エレキ' },
  { value: 'グラス',  label: 'グラス' },
  { value: 'サイコ',  label: 'サイコ' },
  { value: 'ミスト',  label: 'ミスト' },
]

const btnBase = 'h-8 sm:h-7 rounded border px-2 text-xs transition-colors'
const btnOn = 'border-accent-border bg-accent-bg font-medium text-accent'
const btnOff = 'border-edge text-fg-muted hover:border-accent-border hover:text-accent'

function GroupLabel({ children }: { children: string }) {
  return <div className="mb-1 text-[11px] font-semibold text-fg-muted">{children}</div>
}

export function FieldStateBar() {
  const field = useFieldStore()
  const [expanded, setExpanded] = useState(false)

  const toggles = [
    { key: 'isReflect', label: 'リフレクター', value: field.isReflect, set: field.setReflect },
    { key: 'isLightScreen', label: 'ひかりのかべ', value: field.isLightScreen, set: field.setLightScreen },
    { key: 'isAuroraVeil', label: 'オーロラベール', value: field.isAuroraVeil, set: field.setAuroraVeil },
  ]
  const tailwindHint = 'その側のすばやさ2倍（エレキボール・ジャイロボールの威力に影響）'
  const rooms = [
    {
      key: 'isGravity', label: 'じゅうりょく', value: field.isGravity, set: field.setGravity,
      hint: '命中率5/3倍 + 全ポケモン接地（ひこう/ふゆうにじめん技が当たる）',
    },
    {
      key: 'isTrickRoom', label: 'トリックルーム', value: field.isTrickRoom, set: field.setTrickRoom,
      hint: '素早さ順が逆転する場の状態',
    },
    { key: 'isDefenderTailwind', label: 'おいかぜ（防御側）', value: field.isDefenderTailwind, set: field.setDefenderTailwind, hint: tailwindHint },
    { key: 'isAttackerTailwind', label: 'おいかぜ（攻撃側）', value: field.isAttackerTailwind, set: field.setAttackerTailwind, hint: tailwindHint },
  ]

  // 有効な項目（チップ表示用）。clear は各項目の解除操作
  const activeChips: { key: string; label: string; clear: () => void }[] = []
  if (field.weather) activeChips.push({ key: 'weather', label: field.weather, clear: () => field.setWeather(null) })
  if (field.terrain) activeChips.push({ key: 'terrain', label: `${field.terrain}フィールド`, clear: () => field.setTerrain(null) })
  for (const t of [...toggles, ...rooms]) {
    if (t.value) activeChips.push({ key: t.key, label: t.label, clear: () => t.set(false) })
  }
  const activeCount = activeChips.length

  function clearAll() {
    field.setWeather(null)
    field.setTerrain(null)
    ;[...toggles, ...rooms].forEach(t => t.set(false))
  }

  return (
    <section aria-label="場の状態" className="rounded-lg border border-edge bg-surface-1 px-3 py-1.5">
      <div className="flex min-h-[2rem] flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="shrink-0 text-xs font-semibold text-fg-muted">場の状態</h2>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {activeCount === 0 ? (
            <span className="text-xs text-fg-muted">指定なし</span>
          ) : (
            activeChips.map(chip => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                aria-label={`${chip.label}を解除`}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-accent-border bg-accent-bg pl-2.5 pr-2 text-xs font-medium text-accent transition-colors hover:bg-surface-3"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))
          )}
        </div>

        {activeCount > 0 && (
          <span className="count-pill shrink-0" aria-label={`有効な場の効果 ${activeCount}件`}>{activeCount}件</span>
        )}
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          aria-controls="field-state-controls"
          className="h-8 shrink-0 rounded bg-surface-3 px-2.5 text-xs text-fg-muted transition-colors hover:text-fg sm:h-7"
        >
          {expanded ? '閉じる ▴' : '設定を開く ▾'}
        </button>
      </div>

      {expanded && (
        <div id="field-state-controls" className="mt-2 border-t border-edge pt-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
            <div>
              <GroupLabel>天候</GroupLabel>
              <div className="flex flex-wrap gap-1">
                {WEATHERS.map(w => (
                  <button
                    key={String(w.value)}
                    type="button"
                    onClick={() => field.setWeather(w.value)}
                    aria-pressed={field.weather === w.value}
                    className={`${btnBase} ${field.weather === w.value ? btnOn : btnOff}`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <GroupLabel>フィールド</GroupLabel>
              <div className="flex flex-wrap gap-1">
                {TERRAINS.map(t => (
                  <button
                    key={String(t.value)}
                    type="button"
                    onClick={() => field.setTerrain(t.value)}
                    aria-pressed={field.terrain === t.value}
                    className={`${btnBase} ${field.terrain === t.value ? btnOn : btnOff}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <GroupLabel>壁</GroupLabel>
              <div className="flex flex-wrap gap-1">
                {toggles.map(({ key, label, set, value }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => set(!value)}
                    aria-pressed={value}
                    className={`${btnBase} ${value ? btnOn : btnOff}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <GroupLabel>場</GroupLabel>
              <div className="flex flex-wrap gap-1">
                {rooms.map(({ key, label, set, value, hint }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => set(!value)}
                    aria-pressed={value}
                    title={hint}
                    className={`${btnBase} ${value ? btnOn : btnOff}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {(field.isAttackerTailwind || field.isDefenderTailwind) && <p className="text-[11px] text-fg-muted">{tailwindHint}</p>}
            </div>
          </div>

          {activeCount > 0 && (
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={clearAll}
                className="h-8 rounded bg-surface-3 px-2.5 text-xs text-fg-muted transition-colors hover:text-danger-1 sm:h-7"
              >
                すべて解除
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
