/**
 * みがわり・壁の貫通判定。
 *
 * みがわり のHP（身代わり人形が受けるダメージ）は「ダメージ進行」の時系列エンジン
 * （`BattleSequenceCalc` の `substitute` イベント）でシミュレートする。攻撃がみがわりを
 * 貫通するかの判定は、結果行バッジ・加算時の保存値（`buildAttackPayload`）・被ダメ計算
 * （`useBattleSequence`）のいずれも必ずこのモジュールの `resolveSubstituteBypass` に
 * 問い合わせること（唯一の判定元）。
 *
 * 攻撃側の特性による判定のため、かたやぶり系による無効化は考慮しない。
 */

/** 相手のみがわりを無視する特性（すじがねいりは 2026/12/2 調整で追加） */
export const SUBSTITUTE_BYPASS_ABILITIES: readonly string[] = ['すりぬけ', 'すじがねいり']

/** 相手のリフレクター/ひかりのかべ/オーロラベールを無視する特性（すじがねいりは含まない） */
export const SCREEN_BYPASS_ABILITIES: readonly string[] = ['すりぬけ']

export type SubstituteBypassReason = 'ability' | 'sound' | null

export interface SubstituteBypassResult {
  bypass: boolean
  reason: SubstituteBypassReason
  /** ツールチップ用の短い日本語説明（貫通しないときは空文字） */
  detail: string
}

export interface SubstituteBypassInput {
  attackerAbility: string
  move: { flags: { sound?: boolean } }
}

/** 攻撃側の特性が壁（リフレクター等）を無視するか */
export function ignoresScreens(attackerAbility: string): boolean {
  return SCREEN_BYPASS_ABILITIES.includes(attackerAbility)
}

/** 攻撃がみがわりを貫通するか。特性が音技より優先して reason / detail に出る */
export function resolveSubstituteBypass(input: SubstituteBypassInput): SubstituteBypassResult {
  const { attackerAbility, move } = input
  if (SUBSTITUTE_BYPASS_ABILITIES.includes(attackerAbility)) {
    const detail = attackerAbility === 'すじがねいり'
      ? '特性 すじがねいり（2026/12/2 調整）: 相手のみがわりを無視'
      : `特性 ${attackerAbility}: 相手のみがわり・壁を無視`
    return { bypass: true, reason: 'ability', detail }
  }
  if (move.flags.sound === true) {
    return { bypass: true, reason: 'sound', detail: '音技: みがわりを貫通' }
  }
  return { bypass: false, reason: null, detail: '' }
}
