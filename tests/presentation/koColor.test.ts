import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { resolveKoVisual, koLabelText } from '@/presentation/utils/koColor'
import type { KoResult } from '@/domain/models/DamageResult'

const cases: { ko: KoResult; severity: string; token: string }[] = [
  { ko: { type: 'guaranteed', hits: 1 } as KoResult, severity: 'ko-1', token: 'danger-1' },
  { ko: { type: 'chance', hits: 1, probability: 0.5 } as KoResult, severity: 'ko-1-rng', token: 'danger-2' },
  { ko: { type: 'guaranteed', hits: 2 } as KoResult, severity: 'ko-2', token: 'danger-3' },
  { ko: { type: 'chance', hits: 2, probability: 0.3 } as KoResult, severity: 'ko-2', token: 'danger-3' },
  { ko: { type: 'guaranteed', hits: 3 } as KoResult, severity: 'ko-3', token: 'danger-4' },
]

describe('koColor: ラベル色とバー色の一致', () => {
  for (const c of cases) {
    it(`${koLabelText(c.ko)} → ${c.severity}`, () => {
      const v = resolveKoVisual(c.ko)
      expect(v.severity).toBe(c.severity)
      expect(v.textClass).toBe(`text-${c.token}`)
      expect(v.barColorVar).toBe(`var(--${c.token})`)
      expect(v.pillClass).toContain(`text-${c.token}`)
    })
  }

  it('倒せない・4発以上は neutral', () => {
    expect(resolveKoVisual({ type: 'no-ko' } as KoResult).barColorVar).toBe('var(--neutral)')
    expect(resolveKoVisual({ type: 'guaranteed', hits: 5 } as KoResult).severity).toBe('ko-4plus')
  })

  it('撃破確率入力: 1→ko-1 / 0<p<1→ko-1-rng / 0→ko-4plus', () => {
    expect(resolveKoVisual({ koProbability: 1 }).severity).toBe('ko-1')
    expect(resolveKoVisual({ koProbability: 0.4 }).severity).toBe('ko-1-rng')
    expect(resolveKoVisual({ koProbability: 0 }).severity).toBe('ko-4plus')
  })
})

// ── WCAG コントラスト ──
function parseBlock(css: string, selector: RegExp): Record<string, string> {
  const m = css.match(selector)
  if (!m) throw new Error('block not found')
  const start = css.indexOf('{', m.index!)
  let depth = 0, end = start
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}') { depth--; if (depth === 0) { end = i; break } }
  }
  const vars: Record<string, string> = {}
  for (const mm of css.slice(start, end).matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[mm[1]] = mm[2]
  return vars
}
function lum(hex: string): number {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('KO トークンの WCAG コントラスト', () => {
  const css = readFileSync(resolve(__dirname, '../../src/index.css'), 'utf8')
  const light = parseBlock(css, /:root\s*\{/)
  const dark = parseBlock(css, /\.dark\s*\{/)
  const textTokens = ['danger-1', 'danger-2', 'danger-3', 'danger-4']

  for (const t of textTokens) {
    it(`dark ${t} ≥ 4.5:1 on #1c1f25`, () => {
      expect(contrast(dark[t], '#1c1f25')).toBeGreaterThanOrEqual(4.5)
    })
    it(`light ${t} ≥ 4.5:1 on #f3f3ef`, () => {
      expect(contrast(light[t], '#f3f3ef')).toBeGreaterThanOrEqual(4.5)
    })
  }
  it('neutral はバー（グラフィカル）として 3:1 以上、light は文字 4.5:1', () => {
    expect(contrast(dark['neutral'], '#1c1f25')).toBeGreaterThanOrEqual(3)
    expect(contrast(light['neutral'], '#f3f3ef')).toBeGreaterThanOrEqual(4.5)
  })
})
