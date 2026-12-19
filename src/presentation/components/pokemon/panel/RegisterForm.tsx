interface RegisterFormProps {
  nicknameDraft: string
  onChangeNickname: (v: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  onConfirm: () => void
  onCancel: () => void
}

/** 個体登録フォーム（ニックネーム入力 + 保存/キャンセル） */
export function RegisterForm({
  nicknameDraft,
  onChangeNickname,
  onKeyDown,
  onConfirm,
  onCancel,
}: RegisterFormProps) {
  return (
    <div className="flex items-center gap-1.5 rounded border border-edge bg-surface-2 px-2 py-1.5">
      <input
        autoFocus
        type="text"
        value={nicknameDraft}
        onChange={e => onChangeNickname(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="ニックネーム"
        aria-label="登録するニックネーム"
        className="input-base flex-1 text-xs"
      />
      <button
        type="button"
        onClick={onConfirm}
        className="text-xs px-2 py-0.5 rounded border transition-colors bg-accent-bg text-accent border-accent-border flex-shrink-0"
      >
        保存
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3 flex-shrink-0"
      >
        キャンセル
      </button>
    </div>
  )
}
