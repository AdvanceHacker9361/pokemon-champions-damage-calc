import type { KoResult } from '@/domain/models/DamageResult'
import { resolveKoVisual } from '@/presentation/utils/koColor'

interface DamageBarProps {
  percentMin: number
  percentMax: number
  koResult: KoResult
  /** 幅などの上書き用（ミニバー等） */
  className?: string
}

export function DamageBar({ percentMin, percentMax, koResult, className = '' }: DamageBarProps) {
  const clampedMax = Math.min(100, Math.max(0, percentMax))
  const clampedMin = Math.min(clampedMax, Math.max(0, percentMin))
  const color = resolveKoVisual(koResult).barColorVar

  return (
    <div
      role="img"
      aria-label={`ダメージ ${clampedMin.toFixed(1)}%〜${clampedMax.toFixed(1)}%`}
      className={`relative h-2 overflow-hidden rounded-sm bg-surface-3 ${className}`}
    >
      {/* 乱数ゾーン (percentMin〜percentMax): 50%透明度 */}
      <div
        className="absolute inset-y-0 left-0"
        style={{ width: `${clampedMax}%`, backgroundColor: color, opacity: 0.5 }}
      />
      {/* 確定ダメージ帯 (0〜percentMin): 100%透明度 */}
      <div
        className="absolute inset-y-0 left-0"
        style={{ width: `${clampedMin}%`, backgroundColor: color }}
      />
    </div>
  )
}
