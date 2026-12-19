/** id 指定の要素へスムーズスクロール（jsdom 等で scrollIntoView が無い環境では何もしない） */
export function jumpToElement(id: string): void {
  const el = document.getElementById(id)
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}
