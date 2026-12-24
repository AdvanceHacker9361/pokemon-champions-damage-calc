import type { TypeName } from '@/domain/models/Pokemon'
import { getTypeEffectiveness } from '@/domain/constants/typeChart'

/**
 * 常時効果（V3.18.0）
 *
 * 「ダメージ進行」パネルの定数ダメ／回復タブで積み上げる効果の定義。
 * イベント時系列（ProgressionEvent）とは別に保持し、フック層がターン境界に自動展開する。
 *
 * ターンの定義:
 *   - `attack`（usages 分だけ 1 ターンずつ）と `setupTurn` / `substitute` がターンを開始する
 *   - それ以外のイベント（incoming / painSplit / const / recover / megaEvolve / rearmBerry）は
 *     進行中のターンに属する
 *   - 最初のターン開始イベントより前にあるイベントは「ターン 0（開始時）」に属する
 *
 * タイミング:
 *   - `start`     : 時系列の先頭で count 回適用（ステルスロック・まきびし・任意の固定ダメ）
 *   - `turnEnd`   : 各ターン末（次のターン開始イベントの直前、および末尾）に 1 回ずつ適用。
 *                   startTurn 以降の count ターン分。count がターン数を超える分は末尾に追加ターンとして続ける
 *   - `perAttack` : その側が攻撃した直後に 1 回ずつ適用（いのちのたま等）。startTurn 以降、count 回まで
 */

export type PassiveSide = 'attacker' | 'defender'

/** 丸め方式（ポケソル表記に準拠） */
export type Rounding =
  | 'floor' // 切り捨て
  | 'round' // 四捨五入
  | 'roundHalfDown' // 五捨五超入（.5 ちょうどは切り捨て、.5 超は切り上げ）
  | 'ceil' // 切り上げ

export type PassiveAmount =
  /** 対象側の最大HP × num/den を rounding で丸め、最低 1 */
  | { type: 'ratio'; num: number; den: number; rounding: Rounding }
  /** 固定値 */
  | { type: 'fixed'; value: number }
  /** ステルスロック: 最大HP × 1/8 × いわ相性（対象側のタイプで解決）、切り捨て・最低 1 */
  | { type: 'stealthRock' }
  /** もうどく: 適用回数 k（1 始まり、上限 15）に対して 最大HP × k/16 切り捨て・最低 1 */
  | { type: 'toxic' }

export type PassiveTiming = 'start' | 'turnEnd' | 'perAttack'

export type PassiveKind =
  /** 対象側 (side) の HP を減らす */
  | 'damage'
  /** 対象側 (side) の HP を回復する */
  | 'recover'
  /** 対象側 (side) が 1/8 ダメージを受け、反対側が同量回復する（宿り木のタネ） */
  | 'leechSeed'

export interface PassiveEffect {
  id: string
  /** 効果を受ける側 */
  side: PassiveSide
  kind: PassiveKind
  amount: PassiveAmount
  timing: PassiveTiming
  /** 適用回数。'all' は全ターン（turnEnd / perAttack のみ意味を持つ。start で 'all' は 1 回扱い） */
  count: number | 'all'
  /** 最初に適用するターン番号（1 始まり）。start では無視 */
  startTurn: number
  /** 同一ターン末での適用順序（小さいほど先）。プリセットは TURN_END_ORDER から、カスタムは TURN_END_ORDER.custom */
  order: number
  /** カタログ由来のときのプリセットキー */
  presetKey?: string
  /** 表示ラベル（プリセットのラベル、またはカスタム入力の名前） */
  label: string
  /**
   * パネル状態（持ち物・状態異常）から自動導出された効果の由来（`ImpliedPassiveEffects.ts`）。
   * 未指定 = ユーザーがカタログから積んだ手動の効果。
   * 導出効果はストア・スナップショットに保存されず、固定化の対象にもならない。
   */
  origin?: PassiveOrigin
}

/** 導出効果の由来（持ち物 / 状態異常） */
export type PassiveOrigin = 'item' | 'status'

/** 導出効果の表示用サフィックス（手動効果は空文字） */
export function passiveOriginSuffix(origin: PassiveOrigin | undefined): string {
  if (origin === 'item') return '（持ち物）'
  if (origin === 'status') return '（状態異常）'
  return ''
}

export {
  TURN_END_ORDER, PASSIVE_PRESETS, findPassivePreset,
  type PassivePreset, type PassiveTab, type PassiveSubTab,
} from './passive/presets'
export {
  isTurnStartKind, resolveReflectSources, computeTurnRanges, countTurns,
  type PinnedTiming, type TurnEventLike, type TurnRange,
} from './passive/turns'

// ---------------------------------------------------------------------------
// 量の解決
// ---------------------------------------------------------------------------

export function applyRounding(value: number, rounding: Rounding): number {
  switch (rounding) {
    case 'floor':
      return Math.floor(value)
    case 'ceil':
      return Math.ceil(value)
    case 'round':
      return Math.floor(value + 0.5)
    case 'roundHalfDown': {
      // 五捨五超入: 小数部がちょうど 0.5 なら切り捨て、0.5 を超えるなら切り上げ
      const f = Math.floor(value)
      const frac = value - f
      return frac > 0.5 + 1e-9 ? f + 1 : f
    }
  }
}

export interface ResolveAmountContext {
  /** 効果を受ける側の最大HP */
  targetMaxHp: number
  /** 効果を受ける側のタイプ（ステルスロック用） */
  targetTypes: TypeName[]
  /** もうどくの適用回数（1 始まり）。amount.type==='toxic' 以外では無視 */
  toxicCounter?: number
}

/** 常時効果 1 回分の実量（正の整数、最低 1）を解決する */
export function resolvePassiveAmount(amount: PassiveAmount, ctx: ResolveAmountContext): number {
  switch (amount.type) {
    case 'fixed':
      return Math.max(0, Math.floor(amount.value))
    case 'ratio':
      return Math.max(1, applyRounding((ctx.targetMaxHp * amount.num) / amount.den, amount.rounding))
    case 'stealthRock': {
      const eff = getTypeEffectiveness('いわ', ctx.targetTypes)
      return Math.max(1, Math.floor((ctx.targetMaxHp * eff) / 8))
    }
    case 'toxic': {
      const k = Math.min(15, Math.max(1, ctx.toxicCounter ?? 1))
      return Math.max(1, Math.floor((ctx.targetMaxHp * k) / 16))
    }
  }
}
