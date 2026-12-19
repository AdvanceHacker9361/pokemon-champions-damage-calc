import type { PassiveAmount, PassiveKind, PassiveTiming } from '../PassiveEffect'

/**
 * ターン末の適用順序（本編準拠の概略）。
 * 天候ダメ → グラスフィールド回復 → 持ち物回復（たべのこし/くろいヘドロ/ポイズンヒール）
 * → アクアリング/ねをはる → やどりぎ → どく/もうどく → やけど → のろい → バインド/しおづけ → カスタム
 */
export const TURN_END_ORDER = {
  weather: 10,
  grassyTerrain: 20,
  itemHeal: 30,
  aquaRing: 35,
  leechSeed: 40,
  poison: 50,
  burn: 60,
  curse: 70,
  bind: 80,
  saltCure: 85,
  custom: 90,
} as const

export type PassiveTab = 'damage' | 'recover'
export type PassiveSubTab = 'ratio' | 'toxic' | 'fixed' | 'oneShot'

export interface PassivePreset {
  key: string
  tab: PassiveTab
  subTab: PassiveSubTab
  /** 行の主ラベル（例: "1/16 切り捨て"） */
  label: string
  /** ゴースト行・エクスポート用の短い名前（例: "すなあらし"） */
  short: string
  /** 発生源の説明（例: "やけど / しおづけ / すなあらし"） */
  sources: string
  kind: PassiveKind
  amount: PassiveAmount
  timing: PassiveTiming
  order: number
  /** ＋ を押したときの初期 count */
  defaultCount: number | 'all'
  /**
   * perAttack のうち「接触技のときだけ発動する」効果（ゴツゴツメット等）。
   * 展開時に `PassiveExpansionContext.isContactAttack` で判定する
   * （コールバック未指定・技不明のときは従来どおり適用する）。
   */
  requiresContact?: boolean
  /**
   * perAttack のうち「ちからずく で追加効果が消える技では発動しない」効果（いのちのたま の反動）。
   * 展開時に `PassiveExpansionContext.isSheerForceAttack` で判定する
   * （コールバック未指定のときは従来どおり適用する）。
   */
  suppressedBySheerForce?: boolean
}

/**
 * カタログ（ポケソルの構成を参考に Pokémon Champions 向けへ調整）。
 * subTab 'oneShot' は常時効果ではなく「時系列へ単発イベントとして追加」する行（回復技など）。
 */
export const PASSIVE_PRESETS: PassivePreset[] = [
  // ---------- 定数ダメ / 割合 ----------
  {
    key: 'stealthRock',
    short: 'ステロ',
    tab: 'damage',
    subTab: 'ratio',
    label: 'ステルスロック (1/8×相性)',
    sources: '対象側のいわ相性で割合が変わる',
    kind: 'damage',
    amount: { type: 'stealthRock' },
    timing: 'start',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'spikes1',
    short: 'まきびし×1',
    tab: 'damage',
    subTab: 'ratio',
    label: 'まきびし×1 (1/8)',
    sources: '登場時',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'start',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'spikes2',
    short: 'まきびし×2',
    tab: 'damage',
    subTab: 'ratio',
    label: 'まきびし×2 (1/6)',
    sources: '登場時',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 6, rounding: 'floor' },
    timing: 'start',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'spikes3',
    short: 'まきびし×3',
    tab: 'damage',
    subTab: 'ratio',
    label: 'まきびし×3 (1/4)',
    sources: '登場時',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 4, rounding: 'floor' },
    timing: 'start',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'sandstorm',
    short: 'すなあらし',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/16 切り捨て（天候）',
    sources: 'すなあらし',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.weather,
    defaultCount: 'all',
  },
  {
    key: 'burn',
    short: 'やけど',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/16 切り捨て（やけど）',
    sources: 'やけど',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.burn,
    defaultCount: 'all',
  },
  {
    key: 'saltCure',
    short: 'しおづけ',
    tab: 'damage',
    subTab: 'ratio',
    // Champions 仕様: 1/16（本編は 1/8）。Showdown champions mod の saltcure.onResidual
    label: '1/16 切り捨て（しおづけ）',
    sources: 'しおづけ（みず/はがねは 1/8）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.saltCure,
    defaultCount: 'all',
  },
  {
    key: 'saltCureWeak',
    short: 'しおづけ(水/鋼)',
    tab: 'damage',
    subTab: 'ratio',
    // Champions 仕様: 1/8（本編は 1/4）
    label: '1/8 切り捨て（しおづけ 水/鋼）',
    sources: 'しおづけ（対象がみず/はがね）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.saltCure,
    defaultCount: 'all',
  },
  {
    key: 'lifeOrb',
    short: 'いのちのたま',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/10 切り捨て（攻撃ごと）',
    sources: 'いのちのたま',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 10, rounding: 'floor' },
    timing: 'perAttack',
    order: TURN_END_ORDER.custom,
    defaultCount: 'all',
    suppressedBySheerForce: true,
  },
  {
    key: 'rockyHelmet',
    short: 'ゴツゴツメット',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/6 切り捨て（接触技ごと）',
    sources: 'ゴツゴツメット（相手が所持）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 6, rounding: 'floor' },
    timing: 'perAttack',
    order: TURN_END_ORDER.custom,
    defaultCount: 'all',
    requiresContact: true,
  },
  {
    key: 'poison',
    short: 'どく',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/8 切り捨て（どく）',
    sources: 'どく',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.poison,
    defaultCount: 'all',
  },
  {
    key: 'blackSludgeDamage',
    short: 'くろいヘドロ',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/8 切り捨て（持ち物）',
    sources: 'くろいヘドロ（どくタイプ以外が所持）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.itemHeal,
    defaultCount: 'all',
  },
  {
    key: 'leechSeed',
    short: 'やどりぎ',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/8 切り捨て（やどりぎ）',
    sources: 'やどりぎのタネ（反対側が同量回復）',
    kind: 'leechSeed',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.leechSeed,
    defaultCount: 'all',
  },
  {
    key: 'bind',
    short: 'バインド',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/8 切り捨て（バインド）',
    sources: 'しめつける / うずしお / ほのおのうず 等',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.bind,
    defaultCount: 'all',
  },
  {
    key: 'bindBand',
    short: 'バインド(強)',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/6 切り捨て（バインド強化）',
    sources: 'バインド系（しめつけバンド）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 6, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.bind,
    defaultCount: 'all',
  },
  {
    key: 'curse',
    short: 'のろい',
    tab: 'damage',
    subTab: 'ratio',
    label: '1/4 切り捨て（のろい）',
    sources: 'のろい（ゴースト）',
    kind: 'damage',
    amount: { type: 'ratio', num: 1, den: 4, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.curse,
    defaultCount: 'all',
  },
  // ---------- 定数ダメ / もうどく ----------
  {
    key: 'toxic',
    short: 'もうどく',
    tab: 'damage',
    subTab: 'toxic',
    label: 'もうどく (k/16 累進)',
    sources: '1ターン目 1/16 → 2ターン目 2/16 → …（上限 15/16）',
    kind: 'damage',
    amount: { type: 'toxic' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.poison,
    defaultCount: 'all',
  },
  // ---------- 回復 / 割合 ----------
  {
    key: 'leftovers',
    short: 'たべのこし',
    tab: 'recover',
    subTab: 'ratio',
    label: '1/16 切り捨て',
    sources: 'たべのこし',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.itemHeal,
    defaultCount: 'all',
  },
  {
    key: 'blackSludge',
    short: 'くろいヘドロ',
    tab: 'recover',
    subTab: 'ratio',
    label: '1/16 切り捨て（どくタイプ）',
    sources: 'くろいヘドロ（どくタイプが所持）',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.itemHeal,
    defaultCount: 'all',
  },
  {
    key: 'grassyTerrain',
    short: 'グラスF',
    tab: 'recover',
    subTab: 'ratio',
    label: '1/16 切り捨て（フィールド）',
    sources: 'グラスフィールド（地面にいる側）',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.grassyTerrain,
    defaultCount: 'all',
  },
  {
    key: 'poisonHeal',
    short: 'ポイズンヒール',
    tab: 'recover',
    subTab: 'ratio',
    label: '1/8 切り捨て',
    sources: 'ポイズンヒール',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.itemHeal,
    defaultCount: 'all',
  },
  {
    key: 'aquaRing',
    short: 'アクアリング',
    tab: 'recover',
    subTab: 'ratio',
    label: '1/16 切り捨て（アクアリング）',
    sources: 'アクアリング / ねをはる',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 16, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.aquaRing,
    defaultCount: 'all',
  },
  // ---------- 回復 / 単発（時系列へ追加） ----------
  {
    key: 'recover50',
    short: '回復技1/2',
    tab: 'recover',
    subTab: 'oneShot',
    label: '1/2 切り捨て',
    sources: 'じこさいせい / はねやすめ / なまける / ねがいごと',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 2, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'synthesisNormal',
    short: 'こうごうせい系(通常)',
    tab: 'recover',
    subTab: 'oneShot',
    label: '1/2 五捨五超入',
    sources: 'こうごうせい / つきのひかり / あさのひざし（通常）',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 2, rounding: 'roundHalfDown' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'synthesisSun',
    short: 'こうごうせい系(はれ)',
    tab: 'recover',
    subTab: 'oneShot',
    label: '2/3 五捨五超入',
    sources: 'こうごうせい / つきのひかり / あさのひざし（はれ）',
    kind: 'recover',
    amount: { type: 'ratio', num: 2, den: 3, rounding: 'roundHalfDown' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'synthesisWeather',
    short: 'こうごうせい系(雨砂雪)',
    tab: 'recover',
    subTab: 'oneShot',
    label: '1/4 五捨五超入',
    sources: 'こうごうせい / つきのひかり / あさのひざし（雨・砂・雪）',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 4, rounding: 'roundHalfDown' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
  {
    key: 'regenerator',
    short: 'さいせいりょく',
    tab: 'recover',
    subTab: 'oneShot',
    label: '1/3 切り捨て',
    sources: 'さいせいりょく（交代時）',
    kind: 'recover',
    amount: { type: 'ratio', num: 1, den: 3, rounding: 'floor' },
    timing: 'turnEnd',
    order: TURN_END_ORDER.custom,
    defaultCount: 1,
  },
]

export function findPassivePreset(key: string): PassivePreset | undefined {
  return PASSIVE_PRESETS.find((p) => p.key === key)
}
