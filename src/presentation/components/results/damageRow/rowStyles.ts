/** 結果行のバッジ（チップ）用クラス */
export const chipCls =
  'rounded bg-surface-3 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-fg-muted'

/** 結果行のトグルボタン用クラス */
export const toggleCls = (active: boolean, activeCls = 'border-accent-border text-accent') =>
  `h-8 sm:h-7 rounded border px-2 text-xs transition-colors ${
    active ? `bg-surface-3 font-semibold ${activeCls}` : 'border-transparent bg-surface-3 text-fg-muted hover:text-fg'
  }`

/** 1ロール値をKO判定色でクラス取得 */
export function rollKoClass(roll: number, hp: number): string {
  if (roll >= hp) return 'text-danger-1 font-bold'
  if (roll * 2 >= hp) return 'text-danger-2'
  if (roll * 3 >= hp) return 'text-danger-3'
  return 'text-fg-subtle'
}
