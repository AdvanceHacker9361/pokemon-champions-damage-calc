import type { InsertEventCtx } from '../eventInsertActions'

/** 行の持ち主（左アクセントバーの色）。攻撃側=accent / 防御側=warning / 共通=neutral */
export type RowSide = 'attacker' | 'defender' | 'shared'

export const SIDE_BORDER: Record<RowSide, string> = {
  attacker: 'border-l-accent',
  defender: 'border-l-[var(--warning)]',
  shared: 'border-l-[var(--neutral)]',
}

export const INPUT_CLASS = 'input-base h-8 px-1.5 text-xs sm:h-7'

export function readNonNegative(raw: string): number {
  const value = Number(raw)
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

/** 行の外枠（TimelineRow）へ渡す共通プロパティ */
export interface RowFrameProps {
  idx: number
  total: number
  isHighlighted: boolean
  insertCtx: InsertEventCtx
  onInsertAfter: (key: string) => void
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
}
