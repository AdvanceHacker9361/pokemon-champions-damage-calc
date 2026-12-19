import { useSyncExternalStore } from 'react'

/**
 * matchMedia の購読フック。matchMedia が無い環境（jsdom 等）では `null`（不明）を返す。
 * 呼び出し側は null のとき「両方描画」にフォールバックする。
 */
export function useMediaQuery(query: string): boolean | null {
  const subscribe = (cb: () => void) => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
    const mql = window.matchMedia(query)
    mql.addEventListener?.('change', cb)
    return () => mql.removeEventListener?.('change', cb)
  }
  const getSnapshot = (): boolean | null =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : null
  return useSyncExternalStore(subscribe, getSnapshot, () => null)
}
