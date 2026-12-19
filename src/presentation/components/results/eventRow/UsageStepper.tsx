/** ×N の回数ステッパー（攻撃行） */
export function UsageStepper({ usages, onChange }: { usages: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(usages - 1)}
        disabled={usages <= 1}
        className="icon-btn"
        aria-label="回数を減らす"
        title="回数を減らす"
      >−</button>
      <span className="min-w-[2rem] text-center font-mono font-medium tabular-nums text-accent">×{usages}</span>
      <button
        type="button"
        onClick={() => onChange(usages + 1)}
        disabled={usages >= 9}
        className="icon-btn"
        aria-label="回数を増やす"
        title="回数を増やす"
      >+</button>
    </div>
  )
}
