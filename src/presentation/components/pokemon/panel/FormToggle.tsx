/**
 * フォルム切り替えコンポーネント（バトルスイッチ、マイティチェンジ等の2択トグル用）
 */
interface FormToggleProps {
  options: Array<{
    label: string
    active: boolean
    onClick: () => void
  }>
  description: string | React.ReactNode
}

export function FormToggle({ options, description }: FormToggleProps) {
  return (
    <div>
      <label className="label block mb-1">フォルム</label>
      <div className="flex gap-1.5">
        {options.map((opt, idx) => (
          <button
            key={idx}
            type="button"
            onClick={opt.onClick}
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              opt.active
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-fg-subtle mt-0.5">{description}</p>
    </div>
  )
}
