/** タブ ID 生成（sessionStore と同一パターン） */
export function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}
