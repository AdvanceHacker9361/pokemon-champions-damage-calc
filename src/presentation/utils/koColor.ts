import type { KoResult } from '@/domain/models/DamageResult'

/**
 * KO 判定の配色を決める唯一の実装（V5.0.0）。
 *
 * ラベル（文字・ピル）と DamageBar の塗りは必ずここを通し、同じ判定に同じ色を使う。
 *
 * | severity   | 対象                  | 色トークン        |
 * |------------|-----------------------|-------------------|
 * | ko-1       | 確定1発               | --danger-1        |
 * | ko-1-rng   | 乱数1発               | --danger-2        |
 * | ko-2       | 確定2発・乱数2発      | --danger-3        |
 * | ko-3       | 確定3発・乱数3発      | --danger-4        |
 * | ko-4plus   | 4発以上・倒せない     | 文字 --text-secondary / バー --neutral |
 */
export type KoSeverity = 'ko-1' | 'ko-1-rng' | 'ko-2' | 'ko-3' | 'ko-4plus'

export interface KoVisual {
  severity: KoSeverity
  /** 文字色のみを付けるとき用（Tailwind クラス） */
  textClass: string
  /** DamageBar の塗り色（CSS 変数参照） */
  barColorVar: string
  /** ピルバッジとして描画するとき用（文字色・背景・枠・太さを含む） */
  pillClass: string
}

const PILL_BASE = 'inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs leading-4 tabular-nums'

const VISUALS: Record<KoSeverity, KoVisual> = {
  'ko-1': {
    severity: 'ko-1',
    textClass: 'text-danger-1',
    barColorVar: 'var(--danger-1)',
    pillClass: `${PILL_BASE} border border-danger-1/40 bg-[var(--danger-1-bg)] font-bold text-danger-1`,
  },
  'ko-1-rng': {
    severity: 'ko-1-rng',
    textClass: 'text-danger-2',
    barColorVar: 'var(--danger-2)',
    pillClass: `${PILL_BASE} border border-danger-2/40 bg-[var(--danger-2-bg)] font-bold text-danger-2`,
  },
  'ko-2': {
    severity: 'ko-2',
    textClass: 'text-danger-3',
    barColorVar: 'var(--danger-3)',
    pillClass: `${PILL_BASE} border border-danger-3/40 font-bold text-danger-3`,
  },
  'ko-3': {
    severity: 'ko-3',
    textClass: 'text-danger-4',
    barColorVar: 'var(--danger-4)',
    pillClass: `${PILL_BASE} border border-transparent font-semibold text-danger-4`,
  },
  'ko-4plus': {
    severity: 'ko-4plus',
    textClass: 'text-fg-muted',
    barColorVar: 'var(--neutral)',
    pillClass: `${PILL_BASE} border border-transparent font-medium text-fg-muted`,
  },
}

/** 入力: KoResult、または「1 回の試行で倒せる確率」（累積・シーケンスの撃破率） */
export type KoVisualInput = KoResult | { koProbability: number }

export function resolveKoSeverity(input: KoVisualInput): KoSeverity {
  if ('koProbability' in input) {
    if (input.koProbability >= 1) return 'ko-1'
    if (input.koProbability > 0) return 'ko-1-rng'
    return 'ko-4plus'
  }
  if (input.type === 'no-ko') return 'ko-4plus'
  if (input.hits <= 1) return input.type === 'guaranteed' ? 'ko-1' : 'ko-1-rng'
  if (input.hits === 2) return 'ko-2'
  if (input.hits === 3) return 'ko-3'
  return 'ko-4plus'
}

export function koVisualOf(severity: KoSeverity): KoVisual {
  return VISUALS[severity]
}

export function resolveKoVisual(input: KoVisualInput): KoVisual {
  return VISUALS[resolveKoSeverity(input)]
}

/** KO 判定の日本語ラベル（確定N発 / 乱数N発 (XX.X%) / 倒せない） */
export function koLabelText(koResult: KoResult, isVariableMultiHit = false): string {
  if (isVariableMultiHit) {
    if (koResult.type === 'guaranteed') return '確定KO'
    if (koResult.type === 'chance') return `加重KO ${(koResult.probability * 100).toFixed(1)}%`
  }
  if (koResult.type === 'guaranteed') return `確定${koResult.hits}発`
  if (koResult.type === 'chance') {
    return `乱数${koResult.hits}発 (${(koResult.probability * 100).toFixed(1)}%)`
  }
  return '倒せない'
}
