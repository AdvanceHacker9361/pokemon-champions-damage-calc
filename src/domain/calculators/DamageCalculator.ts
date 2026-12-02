import type { ComputedStats, TypeName, Weather, StatusCondition } from '@/domain/models/Pokemon'
import type { MoveData } from '@/domain/models/Move'
import type { BattleField } from '@/domain/models/BattleField'
import type { DamageResult } from '@/domain/models/DamageResult'
import { getTypeEffectiveness } from '@/domain/constants/typeChart'
import { calcKoProbability } from '@/domain/calculators/KoProbabilityCalc'
import { resolveSpecialMove } from '@/domain/calculators/SpecialMoveCalc'
import { resolveBasePower } from '@/domain/calculators/MovePowerResolution'
import { ignoresScreens } from '@/domain/calculators/SubstituteBypass'
import {
  isLevitateLikeAbility,
  isTerrainPulseActive,
  resolveAttackerGrounded,
  resolveEffectiveWeather,
  resolveSkinType,
  resolveWeatherAwareMoveType,
} from '@/domain/calculators/MoveResolution'
import { calcRollPercent } from '@/domain/models/DamageResult'

export interface DamageCalcInput {
  attackerStats: ComputedStats
  attackerTypes: TypeName[]
  attackerAbility: string
  attackerItem: string | null
  /** でんきだま等、種族限定の持ち物効果判定に使う攻撃側の日本語種族名 */
  attackerName?: string
  attackerStatus: StatusCondition
  attackerAbilityActivated?: boolean
  attackerSupremeOverlordBoost?: number  // 0=なし, 1=×1.1, 2=×1.2
  /** へんげんじざい発動中のタイプ一致補正（true=1.5倍, false=なし）。省略時は true */
  attackerProteanStab?: boolean
  attackerRankModifiers: Record<string, number>
  attackerWeight?: number
  /** じゅうでん状態: 次の電気技の威力2倍 */
  attackerChargeActive?: boolean
  /**
   * もらいびの「ほのお威力アップ状態」（メガシンカ後の引き継ぎ用）。
   * 特性がもらいびでなくても ほのお技の攻撃・特攻を 1.5 倍する。
   * もらいび＋attackerAbilityActivated と同時に立っても重複しない
   */
  attackerFlashFireBoosted?: boolean
  /** メトロノーム: 同じ技の連続使用による威力倍率 */
  attackerMetronomeMultiplier?: number
  /**
   * ランク補正を含まない攻撃側実数値。こだいかっせい/クォークチャージの
   * 「最も高いステータス」判定に使う（ゲーム仕様はランク補正前で判定）。省略時は attackerStats で代用
   */
  attackerRawStats?: ComputedStats
  defenderStats: ComputedStats
  defenderTypes: TypeName[]
  defenderAbility: string
  defenderItem: string | null
  defenderStatus: StatusCondition
  defenderAbilityActivated?: boolean
  defenderProteanType?: TypeName | null
  defenderWeight?: number
  /** うちおとす等による接地状態: true のとき じめん技が ひこうタイプ/ふゆう にも当たる */
  defenderGrounded?: boolean
  /** ランク補正を含まない防御側実数値（attackerRawStats と同様） */
  defenderRawStats?: ComputedStats
  /**
   * きょけんとつげき使用後の防御側: 次に防御側が動くまで、受けるダメージが2倍。
   * Showdown の `onSourceModifyDamage: chainModify(2)` と同じく、
   * 他のすべての補正のあとに最終ダメージへ適用する。
   */
  defenderGlaiveRushVulnerable?: boolean
  move: MoveData
  field: BattleField
  isCritical?: boolean
  /**
   * 連続技・おやこあいの2発目以降では半減実が消費済みとなり発動しないため、
   * 2発目以降の計算にこのフラグを true で渡す。
   */
  skipHalfBerry?: boolean
}

/**
 * 防御側の所持アイテムが現在の技に対して半減実として発動するかを判定する
 * （2発目以降の計算が必要かを useDamageCalc 側で判別する用途）
 */
export function wouldHalfBerryActivate(
  defenderItem: string | null,
  moveType: TypeName,
  typeEff: number,
): boolean {
  if (!defenderItem) return false
  const map = HALF_BERRIES
  if (map[defenderItem] !== moveType) return false
  return defenderItem === 'ホズのみ' || typeEff > 1
}

/** 半減実→対応タイプ */
const HALF_BERRIES: Record<string, TypeName> = {
  'オッカのみ': 'ほのお', 'イトケのみ': 'みず', 'ソクノのみ': 'でんき',
  'リンドのみ': 'くさ', 'ヤチェのみ': 'こおり', 'ヨプのみ': 'かくとう',
  'ビアーのみ': 'どく', 'シュカのみ': 'じめん', 'バコウのみ': 'ひこう',
  'ウタンのみ': 'エスパー', 'タンガのみ': 'むし', 'ヨロギのみ': 'いわ',
  'カシブのみ': 'ゴースト', 'ハバンのみ': 'ドラゴン', 'ナモのみ': 'あく',
  'リリバのみ': 'はがね', 'ロゼルのみ': 'フェアリー',
  'ホズのみ': 'ノーマル',
}

/** かたやぶり系: 相手の特性（ふゆう等）を無効化する特性 */
const MOLD_BREAKER_ABILITIES = new Set(['かたやぶり', 'ターボブレイズ', 'テラボルテージ'])

/**
 * かたやぶり系（相手の特性を無視する特性）かを判定する。
 * 文字列比較の重複を避けるため、計算内の全判定とユースケース層からこの関数を使う。
 */
/**
 * もらいびの「ほのお威力アップ状態」が有効か。
 * 特性もらいび＋発動トグル（従来経路）または引き継ぎフラグのどちらか（×1.5 は 1 回だけ）
 */
export function isFlashFireBoostActive(
  attackerAbility: string,
  abilityActivated: boolean | undefined,
  flashFireBoosted: boolean | undefined,
): boolean {
  return (attackerAbility === 'もらいび' && abilityActivated === true) || flashFireBoosted === true
}

export function isMoldBreaker(ability: string | null | undefined): boolean {
  return ability != null && MOLD_BREAKER_ABILITIES.has(ability)
}

/** へんげんじざい系（技タイプ＝自分のタイプに変換される特性） */
const PROTEAN_LIKE_ABILITIES = new Set(['へんげんじざい', 'リベロ'])

/**
 * へんげんじざい / リベロ など「使用技のタイプに自分のタイプが変わる」特性かを判定する。
 * 文字列比較の重複を避けるため、UI・ユースケース層からもこの関数を利用する。
 */
export function isProteanLike(ability: string | null | undefined): boolean {
  return ability != null && PROTEAN_LIKE_ABILITIES.has(ability)
}

/** 特定タイプの技を無効化する特性 → 無効化するタイプ（かたやぶり系で貫通） */
const TYPE_IMMUNITY_ABILITIES: Record<string, TypeName> = {
  'ちょすい': 'みず', 'よびみず': 'みず', 'かんそうはだ': 'みず',
  'ちくでん': 'でんき', 'ひらいしん': 'でんき', 'でんきエンジン': 'でんき',
  'もらいび': 'ほのお',
  'そうしょく': 'くさ',
  'どしょく': 'じめん',
}

/** 技フラグ単位で無効化する特性（かたやぶり系で貫通） */
function isFlagImmuneAbility(defenderAbility: string, move: MoveData): boolean {
  if (defenderAbility === 'ぼうおん') return move.flags.sound
  if (defenderAbility === 'ぼうだん') return move.flags.bullet
  return false
}

/** 五捨五超入（pokeRound）: 0.5を切り上げる四捨五入 */
function pokeRound(n: number): number {
  return Math.floor(n) + (n - Math.floor(n) > 0.5 ? 1 : 0)
}

/**
 * 4096 分率の補正値（例: いのちのたま 5324/4096）を Showdown `battle.modify` と同じ丸めで掛ける。
 * `tr((tr(value * modifier) + 2048 - 1) / 4096)`（＝五捨五超入）
 */
function applyModifier4096(value: number, modifier: number): number {
  return Math.floor((Math.floor(value * modifier) + 2047) / 4096)
}

/**
 * タイプ相性倍率（0 / 0.25 / 0.5 / 1 / 2 / 4 …）を Showdown `modifyDamage` と同じ手順で掛ける。
 * 効果抜群は 1 段ごとに正確に ×2、いまひとつは 1 段ごとに `tr(damage / 2)`（切り捨て）。
 * 例: 0.25倍 = floor(floor(d/2)/2)。無効（0）は呼び出し側で 0 ダメージとして扱うためそのまま返す。
 */
function applyTypeEffectiveness(damage: number, typeEff: number): number {
  if (typeEff <= 0 || typeEff === 1) return damage
  const steps = Math.round(Math.log2(typeEff))
  let d = damage
  for (let i = 0; i < steps; i++) d *= 2
  for (let i = 0; i > steps; i--) d = Math.floor(d / 2)
  return d
}

/**
 * 技の（実効）タイプ相性倍率を解決する。
 * - フリーズドライ: みずタイプへは常に 2倍（他タイプは こおり として判定）
 * - フライングプレス: かくとう と ひこう の相性の積（Showdown `flyingpress.onEffectiveness`）。
 *   技タイプ自体は かくとう のままなので、タイプ一致・特性・持ち物は かくとう として扱う。
 *   ゴーストへは かくとう 側で無効（きもったまは呼び出し側でゴーストを除外済み）。
 *
 * 半減実・フィルター・たつじんのおび等の「効果抜群」判定もこの値を使う。
 */
export function resolveMoveTypeEffectiveness(
  moveType: TypeName,
  moveSpecial: MoveData['special'] | undefined,
  defenderTypes: TypeName[],
): number {
  if (moveSpecial === 'freeze-dry' && defenderTypes.includes('みず')) {
    let eff = 1
    for (const defType of defenderTypes) {
      eff *= defType === 'みず' ? 2 : getTypeEffectiveness('こおり', [defType])
    }
    return eff
  }
  const base: number = getTypeEffectiveness(moveType, defenderTypes)
  if (moveSpecial === 'flying-press' && moveType === 'かくとう') {
    return base * getTypeEffectiveness('ひこう', defenderTypes)
  }
  return base
}

/** まもるを貫通する（接触技 ×0.25 で当たる）特性。Champions 仕様 */
const PROTECT_PIERCING_ABILITIES = new Set(['かんつうドリル', 'ふかしのこぶし'])

/**
 * かんつうドリル / ふかしのこぶし の まもる貫通が発動しているか
 * （手動トグル `attackerAbilityActivated` ∧ 接触技）
 */
export function isProtectPiercingActive(
  attackerAbility: string,
  activated: boolean | undefined,
  move: Pick<MoveData, 'flags'>,
): boolean {
  return activated === true && PROTECT_PIERCING_ABILITIES.has(attackerAbility) && move.flags.contact
}

/**
 * 攻撃側（技の使用者）が接地しているか。
 * だいちのはどうのフィールド判定に使う（じゅうりょく中は全員接地）。
 */
function resolveInputAttackerGrounded(input: DamageCalcInput): boolean {
  return resolveAttackerGrounded({
    types: input.attackerTypes,
    ability: input.attackerAbility,
    item: input.attackerItem,
    isGravity: input.field.isGravity,
  })
}

/** ステータス別補正（わざわい系・こだいかっせい等）の対象となる実数値キー */
export type BoostableStat = 'atk' | 'def' | 'spa' | 'spd'

/**
 * こだいかっせい/クォークチャージで強化されるステータス。
 * ランク補正前の実数値で最も高いもの（同値は こうげき > ぼうぎょ > とくこう > とくぼう > すばやさ の優先）
 */
export function resolveParadoxBoostStat(stats: ComputedStats): BoostableStat | 'spe' {
  const order: (BoostableStat | 'spe')[] = ['atk', 'def', 'spa', 'spd', 'spe']
  let best = order[0]
  for (const k of order) {
    if (stats[k] > stats[best]) best = k
  }
  return best
}

/**
 * こだいかっせい/クォークチャージの発動判定。
 * 手動トグル・ブーストエナジー所持・（こだいかっせい=晴れ / クォークチャージ=エレキフィールド）のいずれかで発動
 */
function isParadoxAbilityActive(
  ability: string,
  activated: boolean | undefined,
  item: string | null,
  effectiveWeather: Weather | null,
  terrain: BattleField['terrain'],
): boolean {
  if (ability === 'こだいかっせい') {
    return activated === true || item === 'ブーストエナジー' || effectiveWeather === 'はれ'
  }
  if (ability === 'クォークチャージ') {
    return activated === true || item === 'ブーストエナジー' || terrain === 'エレキ'
  }
  return false
}

/** わざわい系: 「他のポケモン」の該当ステータスを 0.75 倍にする特性（かたやぶりで貫通不可） */
const RUIN_ABILITY_BY_STAT: Record<BoostableStat, string> = {
  atk: 'わざわいのおふだ',
  def: 'わざわいのつるぎ',
  spa: 'わざわいのうつわ',
  spd: 'わざわいのたま',
}

/**
 * わざわい系の倍率。stat の持ち主（owner）以外が該当特性を持ち、
 * かつ持ち主自身が同じ特性でなければ 0.75（同特性同士は打ち消し合う）
 */
function ruinMultiplier(stat: BoostableStat, ownerAbility: string, otherAbility: string): number {
  const ruin = RUIN_ABILITY_BY_STAT[stat]
  return otherAbility === ruin && ownerAbility !== ruin ? 0.75 : 1
}

/**
 * 技の基本威力を解決（特殊技を含む）。
 * 共有実装 `MovePowerResolution.resolveBasePower` に委譲し、UI 表示と同じ値を返す。
 */
export function resolveInputBasePower(input: DamageCalcInput): number {
  return resolveBasePower({
    move: input.move,
    attackerStats: input.attackerStats,
    defenderStats: input.defenderStats,
    attackerWeight: input.attackerWeight,
    defenderWeight: input.defenderWeight,
    attackerStatus: input.attackerStatus,
    attackerRankModifiers: input.attackerRankModifiers,
    weather: input.field.weather,
    terrain: input.field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
    attackerAbility: input.attackerAbility,
  })
}

/**
 * 基本威力に じゅうでん / どくぼうそう / ねつぼうそう / メトロノーム / Gのちから の倍率を掛けた最終威力
 */
function resolvePower(input: DamageCalcInput, basePower: number): number {
  let power = basePower

  // 威力段階の倍率（Showdown の onBasePower: chainModify で連結してから 1 回だけ丸める）
  let bpMod = 1
  // じゅうでん: 次の電気技の威力2倍（エレキスキン変換後の判定も含む）
  if (input.attackerChargeActive && resolveMoveType(input) === 'でんき') {
    bpMod *= 2
  }
  // どくぼうそう: どく/もうどく状態で物理技の威力2倍
  // （Champions 仕様。本編は 1.5倍。Showdown champions mod の toxicboost は chainModify(2)）
  if (input.attackerAbility === 'どくぼうそう' &&
      (input.attackerStatus === 'どく' || input.attackerStatus === 'もうどく') &&
      input.move.category === '物理') {
    bpMod *= 2
  }
  // ねつぼうそう: やけど状態で特殊技の威力1.5倍
  if (input.attackerAbility === 'ねつぼうそう' && input.attackerStatus === 'やけど' &&
      input.move.category === '特殊') {
    bpMod *= 1.5
  }
  if (bpMod !== 1) {
    power = pokeRound(power * bpMod)
  }

  // メトロノーム: 同じ技の連続成功回数に応じて威力上昇（手動指定）
  if (input.attackerItem === 'メトロノーム') {
    const multiplier = Math.min(2, Math.max(1, input.attackerMetronomeMultiplier ?? 1))
    power = Math.floor(power * multiplier)
  }

  // Gのちから: じゅうりょく中は威力1.5倍
  if (input.move.special === 'grav-apple' && input.field.isGravity) {
    return Math.floor(power * 1.5)
  }

  return power
}

/** 攻撃実数値を解決 */
function resolveAtk(input: DamageCalcInput): number {
  const { move, attackerStats, defenderStats, attackerAbility, attackerItem } = input

  let atk: number
  // 攻撃実数値として参照するステータスとその持ち主（ボディプレス=自分のB、イカサマ=相手のA）
  let atkStat: BoostableStat = move.category === '物理' ? 'atk' : 'spa'
  let atkOwner: 'attacker' | 'defender' = 'attacker'

  // 特殊技による攻撃ステータス変更
  if (move.special) {
    const result = resolveSpecialMove({
      tag: move.special,
      attackerStats,
      defenderStats,
      defenderWeight: input.defenderWeight,
      attackerStatus: input.attackerStatus,
      originalPower: move.power ?? 0,
    })
    if (result.effectiveAtk !== undefined) {
      atk = result.effectiveAtk
      atkStat = result.effectiveAtkStat ?? atkStat
      atkOwner = result.effectiveAtkOwner ?? atkOwner
    } else {
      atk = move.category === '物理' ? attackerStats.atk : attackerStats.spa
    }
  } else {
    atk = move.category === '物理' ? attackerStats.atk : attackerStats.spa
  }
  const resolvedMoveType = resolveMoveType(input)

  // 特性補正（攻撃側）
  let atkMod = 1.0
  if (attackerAbility === 'ちからもち' || attackerAbility === 'ヨガパワー') {
    if (move.category === '物理') atkMod *= 2
  }
  // 特性の天候判定は実際の場の天候を使う（メガソーラーは持ち主の「技」にだけ晴れを適用する）
  const fieldWeather = input.field.weather
  if (attackerAbility === 'サンパワー' && fieldWeather === 'はれ') {
    if (move.category === '特殊') atkMod *= 1.5
  }
  // タイプ別の攻撃実数値強化（自分の A/C を参照する技のみ。Showdown も ModifyAtk/ModifySpA で実装）
  if (atkOwner === 'attacker' && (atkStat === 'atk' || atkStat === 'spa')) {
    // トランジスタ: でんき技 1.3倍（Gen 9 仕様。Gen 8 までは 1.5倍）
    if (attackerAbility === 'トランジスタ' && resolvedMoveType === 'でんき') atkMod *= 1.3
    // りゅうのあぎと: ドラゴン技 1.5倍
    if (attackerAbility === 'りゅうのあぎと' && resolvedMoveType === 'ドラゴン') atkMod *= 1.5
    // いわはこび: いわ技 1.5倍
    if (attackerAbility === 'いわはこび' && resolvedMoveType === 'いわ') atkMod *= 1.5
  }
  // こだいかっせい/クォークチャージ（攻撃側）: 最も高いステータスが参照中の攻撃実数値なら 1.3倍
  if (atkOwner === 'attacker' &&
      isParadoxAbilityActive(attackerAbility, input.attackerAbilityActivated, attackerItem,
                             fieldWeather, input.field.terrain) &&
      resolveParadoxBoostStat(input.attackerRawStats ?? attackerStats) === atkStat) {
    atkMod *= 1.3
  }
  // わざわい系: 相手の特性が参照中の攻撃ステータスを 0.75 倍（同特性同士は無効）
  atkMod *= atkOwner === 'attacker'
    ? ruinMultiplier(atkStat, attackerAbility, input.defenderAbility)
    : ruinMultiplier(atkStat, input.defenderAbility, attackerAbility)
  // こんじょう: 状態異常時に物理攻撃1.5倍
  if (attackerAbility === 'こんじょう' && input.attackerStatus !== null) {
    if (move.category === '物理') atkMod *= 1.5
  }
  // はりきり: 物理攻撃1.5倍
  if (attackerAbility === 'はりきり') {
    if (move.category === '物理') atkMod *= 1.5
  }
  // HP1/3以下で発動するピンチ特性（手動トグル）
  if (input.attackerAbilityActivated) {
    if (attackerAbility === 'げきりゅう' && move.type === 'みず') atkMod *= 1.5
    if (attackerAbility === 'もうか'     && move.type === 'ほのお') atkMod *= 1.5
    if (attackerAbility === 'しんりょく' && move.type === 'くさ') atkMod *= 1.5
    if (attackerAbility === 'むしのしらせ' && move.type === 'むし') atkMod *= 1.5
    // はりこみ: 交代直後の相手に対して攻撃・特攻2倍（Showdown も攻撃実数値補正で実装）
    if (attackerAbility === 'はりこみ') atkMod *= 2
  }

  // もらいび: ほのお技を受けて発動した後、ほのお技の攻撃・特攻 1.5 倍（Showdown も攻撃実数値補正）。
  // 「ほのお威力アップ状態」はメガシンカ後も引き継がれる（2026/12/2 調整）ため、
  // 特性がもらいびでなくても attackerFlashFireBoosted なら適用する。両方立っていても 1 回だけ
  if (isFlashFireBoostActive(attackerAbility, input.attackerAbilityActivated, input.attackerFlashFireBoosted) &&
      move.type === 'ほのお') {
    atkMod *= 1.5
  }

  // そうだいしょう: 味方の倒れた数に応じて攻撃・特攻を強化（手動入力）
  if (attackerAbility === 'そうだいしょう' && input.attackerSupremeOverlordBoost) {
    atkMod *= 1 + input.attackerSupremeOverlordBoost * 0.1
  }

  // 持ち物補正（攻撃側）
  if (attackerItem === 'こだわりハチマキ' && move.category === '物理') atkMod *= 1.5
  if (attackerItem === 'こだわりメガネ' && move.category === '特殊') atkMod *= 1.5
  // でんきだま: ピカチュウ専用、物理・特殊どちらも攻撃実数値2倍（Gen4+）
  if (attackerItem === 'でんきだま' && input.attackerName === 'ピカチュウ') atkMod *= 2

  return Math.floor(atk * atkMod)
}

/** 防御実数値を解決 */
function resolveDef(input: DamageCalcInput): number {
  const { move, attackerStats, defenderStats, defenderAbility, defenderItem } = input

  let def: number
  let effectiveDefStat: 'def' | 'spd' = move.category === '物理' ? 'def' : 'spd'

  if (move.special) {
    const result = resolveSpecialMove({
      tag: move.special,
      attackerStats,
      defenderStats,
      defenderWeight: input.defenderWeight,
      attackerStatus: input.attackerStatus,
      originalPower: move.power ?? 0,
    })
    if (result.effectiveDef !== undefined) {
      def = result.effectiveDef
      effectiveDefStat = result.effectiveDefStat ?? effectiveDefStat
    } else {
      def = move.category === '物理' ? defenderStats.def : defenderStats.spd
    }
  } else {
    def = move.category === '物理' ? defenderStats.def : defenderStats.spd
  }

  // 特性補正（防御側）
  let defMod = 1.0
  if (defenderAbility === 'ふわふわもうふ' || defenderAbility === 'もふもふ') {
    if (move.flags.contact) defMod *= 0.5
  }
  // ふしぎなうろこ: 状態異常時に防御1.5倍（statusフィールドから自動判定）
  if (defenderAbility === 'ふしぎなうろこ' && input.defenderStatus !== null) {
    if (effectiveDefStat === 'def') defMod *= 1.5
  }
  // かたやぶり系は防御側の防御補正特性（ファーコート・くさのけがわ）も貫通する
  const defenseAbilitySuppressed = isMoldBreaker(input.attackerAbility)
  // ファーコート: 防御実数値2倍
  if (defenderAbility === 'ファーコート' && !defenseAbilitySuppressed) {
    if (effectiveDefStat === 'def') defMod *= 2
  }
  // くさのけがわ: グラスフィールド中は防御実数値1.5倍
  if (defenderAbility === 'くさのけがわ' && !defenseAbilitySuppressed &&
      input.field.terrain === 'グラス') {
    if (effectiveDefStat === 'def') defMod *= 1.5
  }

  // 砂嵐時の岩タイプ特防1.5倍
  // 実際の場の天候で判定する（攻撃側のメガソーラーは防御側の天候補正を変えない）
  const fieldWeather = input.field.weather
  if (fieldWeather === 'すなあらし') {
    if (effectiveDefStat === 'spd') {
      if (input.defenderTypes?.includes('いわ')) defMod *= 1.5
    }
  }
  // 雪時の氷タイプ防御1.5倍
  if (fieldWeather === 'ゆき') {
    if (effectiveDefStat === 'def') {
      if (input.defenderTypes?.includes('こおり')) defMod *= 1.5
    }
  }

  // 持ち物補正（防御側）
  if (defenderItem === 'とつげきチョッキ' && effectiveDefStat === 'spd') defMod *= 1.5
  if (defenderItem === 'しんかのきせき') defMod *= 1.5

  // こだいかっせい/クォークチャージ（防御側）: 最も高いステータスが参照中の防御実数値なら 1.3倍
  if (isParadoxAbilityActive(defenderAbility, input.defenderAbilityActivated, defenderItem,
                             fieldWeather, input.field.terrain) &&
      resolveParadoxBoostStat(input.defenderRawStats ?? defenderStats) === effectiveDefStat) {
    defMod *= 1.3
  }
  // わざわいのつるぎ/たま: 攻撃側が持つと防御側の B/D を 0.75 倍（同特性同士は無効・かたやぶり貫通不可）
  defMod *= ruinMultiplier(effectiveDefStat, defenderAbility, input.attackerAbility)

  return Math.floor(def * defMod)
}

/** 技のタイプを解決（スキン特性・フィールド（だいちのはどう）によるタイプ変換を含む） */
function resolveMoveType(input: DamageCalcInput): TypeName {
  return resolveWeatherAwareMoveType({
    moveType: input.move.type,
    moveSpecial: input.move.special,
    weather: input.field.weather,
    terrain: input.field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
    attackerAbility: input.attackerAbility,
  })
}

/**
 * ダメージ計算メイン関数
 * Gen9 ダメージ計算式 + Champions フィールド補正
 * Champions仕様: 16段階乱数ロール（85〜100）すべてを返す
 */
export function calculateDamage(input: DamageCalcInput): DamageResult {
  const { move, attackerAbility, defenderAbility,
          attackerStatus, defenderStats, field, isCritical = false } = input
  const effectiveCritical =
    isCritical && defenderAbility !== 'シェルアーマー' && defenderAbility !== 'カブトアーマー'

  const basePower = resolveInputBasePower(input)
  const power = resolvePower(input, basePower)
  if (power === 0) {
    const zeroRolls = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0] as DamageResult['rolls']
    return {
      rolls: zeroRolls, min: 0, max: 0,
      defenderMaxHp: defenderStats.hp,
      percentMin: 0, percentMax: 0,
      koResult: { type: 'no-ko' },
      basePower,
    }
  }

  const atk = resolveAtk(input)
  const def = resolveDef(input)
  const moveType = resolveMoveType(input)
  // だいちのはどうがフィールドでタイプ変化している間、スキン特性は何もしない（×1.2も乗らない）
  const terrainPulseActive = isTerrainPulseActive({
    moveSpecial: move.special,
    terrain: field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
  })

  // へんげんじざい / リベロ: 防御側タイプを変換済みタイプで上書き
  const baseDefenderTypes: TypeName[] =
    (isProteanLike(defenderAbility) &&
     input.defenderAbilityActivated &&
     input.defenderProteanType != null)
      ? [input.defenderProteanType]
      : input.defenderTypes

  // きもったま: ノーマル/かくとう技がゴーストタイプに対しても等倍以上で当たる
  const scrappyActive = attackerAbility === 'きもったま' &&
    (moveType === 'ノーマル' || moveType === 'かくとう')
  const effectiveDefenderTypes: TypeName[] = scrappyActive
    ? baseDefenderTypes.filter(t => t !== 'ゴースト')
    : baseDefenderTypes

  // 接地: じめん技に対して ひこうタイプ / 浮遊系特性の無効化を解除
  // うちおとす（個別トグル） または じゅうりょく（場全体） または くろいてっきゅう所持で発生
  const grounded = input.defenderGrounded === true || field.isGravity === true ||
    input.defenderItem === 'くろいてっきゅう'
  // 接地中はひこうタイプのじめん無効化を解除（他タイプの相性は維持）
  const groundEffectiveTypes: TypeName[] =
    moveType === 'じめん' && grounded
      ? effectiveDefenderTypes.filter(t => t !== 'ひこう')
      : effectiveDefenderTypes
  // ふゆう / うなぎのぼり: じめん技を無効化（接地時 または かたやぶり系特性で解除）
  const hasLevitateLikeGroundImmunity = isLevitateLikeAbility(defenderAbility)
  const levitateImmuneToGround =
    hasLevitateLikeGroundImmunity && moveType === 'じめん' &&
    !grounded && !isMoldBreaker(attackerAbility)
  const airBalloonImmuneToGround =
    input.defenderItem === 'ふうせん' && moveType === 'じめん' && !grounded
  // タイプ／フラグ単位の無効化特性（ちょすい・ぼうおん等）。かたやぶり系で貫通される
  const abilityTypeImmune =
    !isMoldBreaker(attackerAbility) &&
    (TYPE_IMMUNITY_ABILITIES[defenderAbility] === moveType ||
     isFlagImmuneAbility(defenderAbility, move))

  // ===== 基本ダメージ =====
  // floor((レベル×2÷5+2)) = floor((50×2÷5+2)) = floor(22) = 22
  const levelCalc = Math.floor(50 * 2 / 5 + 2)  // = 22 (レベル50固定)
  const baseDamage = Math.floor(
    Math.floor(levelCalc * power * atk / def) / 50
  ) + 2

  // ===== 補正の逐次適用 =====
  let damage = baseDamage

  // 1. 天候補正（メガソーラーは持ち主自身の技にだけ晴れを適用）
  damage = applyWeatherModifier(damage, moveType, resolveEffectiveWeather({
    weather: input.field.weather,
    attackerAbility: input.attackerAbility,
  }), defenderAbility)

  // 2. フィールド補正（乱数より前に適用: Gen8+ / Showdown 準拠）
  //    強化は使用者の接地、軽減は受ける側の接地が条件（ひこう/ふゆう/ふうせんは非接地）
  const defenderGroundedForTerrain = grounded || resolveAttackerGrounded({
    types: effectiveDefenderTypes,
    ability: defenderAbility,
    item: input.defenderItem,
    isGravity: field.isGravity,
  })
  damage = applyFieldModifier(
    damage, moveType, field.terrain, move.name,
    resolveInputAttackerGrounded(input), defenderGroundedForTerrain,
  )

  // 3. 急所補正（1.5倍）
  if (effectiveCritical) {
    damage = pokeRound(damage * 1.5)
  }

  // 3. 乱数（Champions仕様: 16段階 85〜100を100で割った値）
  const rolls: number[] = []
  for (let r = 85; r <= 100; r++) {
    rolls.push(Math.floor(damage * r / 100))
  }

  // タイプ相性（フリーズドライ・フライングプレスを含む。ロールに依存しないため 1 回だけ解決）
  const typeEff = resolveMoveTypeEffectiveness(
    moveType,
    move.special,
    move.special === 'freeze-dry' ? effectiveDefenderTypes : groundEffectiveTypes,
  )

  // 4〜7 の補正はロールごとに適用
  const finalRolls = rolls.map(roll => {
    let d = roll

    // 4. タイプ一致補正 (STAB)
    // へんげんじざい: 技タイプ=自分のタイプになるため常にSTAB
    // ただし attackerProteanStab=false のときはSTABを乗せない（可変STAB）
    const proteanActive = isProteanLike(attackerAbility) && input.attackerAbilityActivated
    const hasSTAB = proteanActive
      ? (input.attackerProteanStab ?? true)
      : input.attackerTypes.includes(moveType)
    if (hasSTAB) {
      if (attackerAbility === 'てきおうりょく') {
        d = pokeRound(d * 2.0)
      } else {
        d = pokeRound(d * 1.5)
      }
    }

    // 5. タイプ相性（へんげんじざい発動時は変換後タイプで判定）
    //    抜群は正確に ×2、いまひとつは 1 段ごとに切り捨て（Showdown modifyDamage 準拠）
    d = applyTypeEffectiveness(d, typeEff)

    // 6. やけど補正（物理技0.5倍）
    // からげんきはやけどでも威力上昇（2倍）して減衰なし
    const isFacade = move.special === 'facade'
    const gutsActive = attackerAbility === 'こんじょう' && attackerStatus !== null
    if (attackerStatus === 'やけど' && move.category === '物理' && !isFacade && !gutsActive) {
      d = pokeRound(d * 0.5)
    }

    // 7. その他補正
    d = applyOtherModifiers(d, input, moveType, typeEff, terrainPulseActive)

    // 8. きょけんとつげき後の被ダメ2倍（すべての補正の最後に適用）
    if (input.defenderGlaiveRushVulnerable) {
      d = pokeRound(d * 2)
    }

    // 9. かんつうドリル / ふかしのこぶし: まもるを貫通した接触技は ×0.25
    //    （Showdown champions mod: 最終補正 ModifyDamage の後に battle.modify(baseDamage, 0.25)）
    if (isProtectPiercingActive(attackerAbility, input.attackerAbilityActivated, move)) {
      d = applyModifier4096(d, 1024)
    }

    return Math.max(1, d)  // 最低1ダメージ（無効タイプは0）
  })

  // 無効タイプは0（へんげんじざい発動時は変換後タイプで判定）
  // フライングプレスは かくとう×ひこう の積なので、どちらかが無効なら 0
  let typeEffCheck: number = move.special === 'flying-press'
    ? typeEff
    : getTypeEffectiveness(moveType, groundEffectiveTypes)
  if (move.special === 'freeze-dry') {
    // みずタイプへの無効化はない（こおりに免疫なし）
    typeEffCheck = typeEffCheck === 0 ? 0 : 1  // 0以外はすべて有効
  }
  // 浮遊系特性: じめん技を無効化（接地・かたやぶり系で解除済みの場合は false）
  if (levitateImmuneToGround || airBalloonImmuneToGround || abilityTypeImmune) typeEffCheck = 0
  const effectiveRolls = typeEffCheck === 0
    ? ([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0] as DamageResult['rolls'])
    : (finalRolls as DamageResult['rolls'])

  const min = effectiveRolls[0]
  const max = effectiveRolls[15]
  const defHp = defenderStats.hp

  return {
    rolls: effectiveRolls,
    min,
    max,
    defenderMaxHp: defHp,
    percentMin: calcRollPercent(min, defHp),
    percentMax: calcRollPercent(max, defHp),
    koResult: calcKoProbability(Array.from(effectiveRolls), defHp),
    basePower,
  }
}

function applyWeatherModifier(
  damage: number,
  moveType: TypeName,
  weather: Weather,
  _defenderAbility: string,
): number {
  if (weather === 'はれ') {
    if (moveType === 'ほのお') return pokeRound(damage * 1.5)
    if (moveType === 'みず')   return pokeRound(damage * 0.5)
  }
  if (weather === 'あめ') {
    if (moveType === 'みず')   return pokeRound(damage * 1.5)
    if (moveType === 'ほのお') return pokeRound(damage * 0.5)
  }
  return damage
}

/** 5325/4096 (≒1.3002) による五捨五超入 — Gen8+ フィールド倍率のShowdown準拠値 */
function applyField13x(damage: number): number {
  return Math.floor((damage * 5325 + 2047) / 4096)
}

/**
 * フィールド補正。
 * - 威力強化（エレキ/グラス/サイコ ×1.3）は技の使用者が接地している場合のみ
 * - 軽減（グラス: じしん系 ×0.5、ミスト: ドラゴン技 ×0.5）は技を受ける側が接地している場合のみ
 */
function applyFieldModifier(
  damage: number,
  moveType: TypeName,
  terrain: 'エレキ' | 'グラス' | 'サイコ' | 'ミスト' | null,
  moveName: string,
  attackerGrounded: boolean,
  defenderGrounded: boolean,
): number {
  if (attackerGrounded) {
    if (terrain === 'エレキ' && moveType === 'でんき') return applyField13x(damage)
    if (terrain === 'グラス' && moveType === 'くさ')   return applyField13x(damage)
    if (terrain === 'サイコ' && moveType === 'エスパー') return applyField13x(damage)
  }
  if (defenderGrounded) {
    if (terrain === 'グラス' &&
        (moveName === 'じしん' || moveName === 'じならし' || moveName === 'マグニチュード')) {
      return pokeRound(damage * 0.5)
    }
    if (terrain === 'ミスト' && moveType === 'ドラゴン') return pokeRound(damage * 0.5)
  }
  return damage
}

function applyOtherModifiers(
  damage: number,
  input: DamageCalcInput,
  moveType: TypeName,
  typeEff: number,
  /** だいちのはどうがフィールドでタイプ変化中（スキン特性の×1.2を抑止する） */
  terrainPulseActive = false,
): number {
  let d = damage
  const { attackerAbility, attackerItem, defenderAbility, defenderItem,
          move, field, isCritical = false } = input
  const effectiveCritical =
    isCritical && defenderAbility !== 'シェルアーマー' && defenderAbility !== 'カブトアーマー'

  // 壁補正（急所時・すりぬけ時は壁無効）
  if (!effectiveCritical && !ignoresScreens(attackerAbility)) {
    if (field.isAuroraVeil) {
      d = pokeRound(d * 0.5)
    } else if (field.isReflect && move.category === '物理') {
      d = pokeRound(d * 0.5)
    } else if (field.isLightScreen && move.category === '特殊') {
      d = pokeRound(d * 0.5)
    }
  }

  // 特性補正（防御側）
  // マルチスケイル/ファントムガード: HP満タン時ダメージ0.5倍（手動トグルで有効化）
  if ((defenderAbility === 'マルチスケイル' || defenderAbility === 'ファントムガード') &&
      input.defenderAbilityActivated) {
    d = pokeRound(d * 0.5)
  }
  if (defenderAbility === 'フィルター' || defenderAbility === 'ハードロック') {
    if (typeEff > 1) d = pokeRound(d * 0.75)
  }
  // かたやぶり系は防御側の被ダメ軽減特性（はどうのぼうご・パンクロック）を貫通する
  const defenderAbilitySuppressed = isMoldBreaker(attackerAbility)
  // はどうのぼうご: 接触技のダメージ0.5倍
  if (defenderAbility === 'はどうのぼうご' && !defenderAbilitySuppressed && move.flags.contact) {
    d = pokeRound(d * 0.5)
  }
  // パンクロック（防御側）: 音技のダメージ0.5倍
  if (defenderAbility === 'パンクロック' && !defenderAbilitySuppressed && move.flags.sound) {
    d = pokeRound(d * 0.5)
  }
  if (defenderAbility === 'もふもふ' && move.type === 'ほのお') {
    d = pokeRound(d * 2)
  }
  // あついしぼう: ほのお/こおり技を0.5倍
  if (defenderAbility === 'あついしぼう' && (moveType === 'ほのお' || moveType === 'こおり')) {
    d = pokeRound(d * 0.5)
  }
  // こおりのりんぷん: 特殊技のダメージ0.5倍（かたやぶり系で貫通）
  if (defenderAbility === 'こおりのりんぷん' && !defenderAbilitySuppressed && move.category === '特殊') {
    d = pokeRound(d * 0.5)
  }
  // すいほう（防御側）: ほのお技を0.5倍
  if (defenderAbility === 'すいほう' && moveType === 'ほのお') {
    d = pokeRound(d * 0.5)
  }
  // たいねつ: ほのお技を0.5倍
  if (defenderAbility === 'たいねつ' && moveType === 'ほのお') {
    d = pokeRound(d * 0.5)
  }
  // かんそうはだ: ほのお技を1.25倍（みず技は無効化側で処理）
  if (defenderAbility === 'かんそうはだ' && moveType === 'ほのお') {
    d = pokeRound(d * 1.25)
  }

  // フェアリーオーラ: 攻撃側・防御側どちらが持っていてもフェアリー技1.33倍
  if ((attackerAbility === 'フェアリーオーラ' || defenderAbility === 'フェアリーオーラ') &&
      moveType === 'フェアリー') {
    d = pokeRound(d * 4 / 3)
  }

  // 攻撃側特性
  // TODO: テクニシャン〜スキン特性、および下の ちからのハチマキ・タイプ強化アイテム等は
  //   Showdown では「威力」段階（onBasePower の chainModify）の補正だが、ここでは乱数後の
  //   ダメージに逐次掛けているため ±1 程度ずれることがある（別タスクで威力段階へ移す）
  if (attackerAbility === 'テクニシャン') {
    if ((move.power ?? 0) <= 60) d = pokeRound(d * 1.5)
  }
  if (attackerAbility === 'いろめがね') {
    if (typeEff < 1 && typeEff > 0) d = pokeRound(d * 2)
  }
  // かたいツメ: 接触技の威力1.3倍
  if (attackerAbility === 'かたいツメ' && move.flags.contact) {
    d = pokeRound(d * 1.3)
  }
  // ちからずく: 追加効果を持つ技の威力1.3倍
  if (attackerAbility === 'ちからずく' && move.hasSecondaryEffect) {
    d = pokeRound(d * 1.3)
  }
  // ほのおのたてがみ: ほのお技の威力1.5倍
  if (attackerAbility === 'ほのおのたてがみ' && moveType === 'ほのお') {
    d = pokeRound(d * 1.5)
  }
  // すてみ: 反動技の威力1.2倍
  if (attackerAbility === 'すてみ' && move.flags.recoil) {
    d = pokeRound(d * 1.2)
  }
  // てつのこぶし: パンチ技の威力1.2倍
  if (attackerAbility === 'てつのこぶし' && move.flags.punch) {
    d = pokeRound(d * 1.2)
  }
  // メガランチャー: はどう技の威力1.5倍
  if (attackerAbility === 'メガランチャー' && move.flags.pulse) {
    d = pokeRound(d * 1.5)
  }
  // きれあじ: 切る属性技の威力1.5倍
  if (attackerAbility === 'きれあじ' && move.flags.slice) {
    d = pokeRound(d * 1.5)
  }
  // がんじょうあご: かみつく属性技の威力1.5倍
  if (attackerAbility === 'がんじょうあご' && move.flags.bite) {
    d = pokeRound(d * 1.5)
  }
  // パンクロック（攻撃側）: 音技の威力1.3倍
  if (attackerAbility === 'パンクロック' && move.flags.sound) {
    d = pokeRound(d * 1.3)
  }
  // はがねのせいしん: はがね技の威力1.5倍（スキン等の変換後タイプで判定）
  if (attackerAbility === 'はがねのせいしん' && moveType === 'はがね') {
    d = pokeRound(d * 1.5)
  }
  // すいほう（攻撃側）: みず技を2倍
  if (attackerAbility === 'すいほう' && moveType === 'みず') {
    d = pokeRound(d * 2)
  }
  // すなのちから: すなあらし時にいわ/はがね/じめん技1.3倍
  // 特性の天候判定のため実際の場の天候を使う
  if (attackerAbility === 'すなのちから' && input.field.weather === 'すなあらし') {
    if (moveType === 'いわ' || moveType === 'はがね' || moveType === 'じめん') {
      d = pokeRound(d * 1.3)
    }
  }
  // スキン特性: ノーマル→他タイプ変換 + 威力1.2倍
  // だいちのはどうがフィールドでタイプ変化している場合、変換はフィールド側が行うため×1.2は乗らない
  if (resolveSkinType(attackerAbility) !== null &&
      move.type === 'ノーマル' && move.special !== 'weather-ball' && !terrainPulseActive) {
    d = pokeRound(d * 1.2)
  }

  // 持ち物補正（攻撃側）
  // いのちのたま 5324/4096・たつじんのおび 4915/4096（Showdown の chainModify 値と丸め）
  if (attackerItem === 'いのちのたま') {
    d = applyModifier4096(d, 5324)
  }
  if (attackerItem === 'たつじんのおび' && typeEff > 1) {
    d = applyModifier4096(d, 4915)
  }
  if (attackerItem === 'ちからのハチマキ' && move.category === '物理') {
    d = Math.floor(d * 1.1)
  }
  if (attackerItem === 'ものしりメガネ' && move.category === '特殊') {
    d = Math.floor(d * 1.1)
  }
  if (attackerItem === 'パンチグローブ' && move.flags.punch) {
    d = Math.floor(d * 1.1)
  }
  // タイプ強化アイテム（各種+1.2倍）
  const typeBoostItems: Record<string, TypeName> = {
    'シルクのスカーフ': 'ノーマル',
    'もくたん': 'ほのお', 'しんぴのしずく': 'みず', 'じしゃく': 'でんき',
    'きせきのたね': 'くさ', 'とけないこおり': 'こおり', 'くろおび': 'かくとう',
    'どくバリ': 'どく', 'やわらかいすな': 'じめん', 'するどいくちばし': 'ひこう',
    'まがったスプーン': 'エスパー', 'ぎんのこな': 'むし', 'かたいいし': 'いわ',
    'のろいのおふだ': 'ゴースト', 'りゅうのキバ': 'ドラゴン', 'くろいメガネ': 'あく', 'くろいめがね': 'あく',
    'メタルコート': 'はがね', 'ようせいのハネ': 'フェアリー',
    // 旧表記（誤記）。既存の保存済みセッション/登録ビルド互換のためレガシーエイリアスとして維持
    'ようせいのはね': 'フェアリー',
    'さざなみのおこう': 'みず', 'うしおのおこう': 'みず',
    'おはなのおこう': 'くさ', 'がんせきおこう': 'いわ', 'あやしいおこう': 'エスパー',
    'ひのたまプレート': 'ほのお', 'しずくプレート': 'みず', 'いかずちプレート': 'でんき',
    'みどりのプレート': 'くさ', 'つららのプレート': 'こおり', 'こぶしのプレート': 'かくとう',
    'もうどくプレート': 'どく', 'だいちのプレート': 'じめん', 'あおぞらプレート': 'ひこう',
    'ふしぎのプレート': 'エスパー', 'たまむしプレート': 'むし', 'がんせきプレート': 'いわ',
    'もののけプレート': 'ゴースト', 'りゅうのプレート': 'ドラゴン', 'こわもてプレート': 'あく',
    'こうてつプレート': 'はがね', 'せいれいプレート': 'フェアリー',
  }
  if (attackerItem && typeBoostItems[attackerItem] === moveType) {
    d = Math.floor(d * 1.2)
  }
  const typeGemItems: Record<string, TypeName> = {
    'ノーマルジュエル': 'ノーマル',
    'ほのおのジュエル': 'ほのお', 'みずのジュエル': 'みず', 'でんきのジュエル': 'でんき',
    'くさのジュエル': 'くさ', 'こおりのジュエル': 'こおり', 'かくとうジュエル': 'かくとう',
    'どくのジュエル': 'どく', 'じめんのジュエル': 'じめん', 'ひこうのジュエル': 'ひこう',
    'エスパージュエル': 'エスパー', 'むしのジュエル': 'むし', 'いわのジュエル': 'いわ',
    'ゴーストジュエル': 'ゴースト', 'ドラゴンジュエル': 'ドラゴン', 'あくのジュエル': 'あく',
    'はがねのジュエル': 'はがね', 'フェアリージュエル': 'フェアリー',
  }
  if (attackerItem && typeGemItems[attackerItem] === moveType) {
    d = Math.floor(d * 1.3)
  }
  // 半減実
  // - 通常: 該当タイプ かつ 効果抜群（typeEff > 1）のとき 0.5 倍
  // - ホズのみ（ノーマル半減）のみ例外: 効果抜群でなくても発動
  // - skipHalfBerry: 連続技・おやこあいの2発目以降は消費済みのためスキップ
  if (!input.skipHalfBerry && wouldHalfBerryActivate(defenderItem, moveType, typeEff)) {
    d = pokeRound(d * 0.5)
  }

  return d
}
