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
 * 4096 分率の補正値を Showdown `chainModify` / @smogon/calc `chainMods` と同じ手順で連結する。
 * `M = (M × mod + 2048) >> 12`（4096 は無補正なので飛ばす）。
 * 段階（威力・攻撃・防御・最終）ごとに 1 回だけ連結し、結果を `applyModifier4096` で 1 回だけ掛ける
 */
export function chainModifiers(mods: readonly number[]): number {
  let m = 4096
  for (const mod of mods) {
    if (mod !== 4096) m = Math.floor((m * mod + 2048) / 4096)
  }
  return m
}

/** タイプ強化アイテム（各種 4915/4096 ≒ 1.2倍、威力段階） */
const TYPE_BOOST_ITEMS: Record<string, TypeName> = {
  'シルクのスカーフ': 'ノーマル',
  'もくたん': 'ほのお', 'しんぴのしずく': 'みず', 'じしゃく': 'でんき',
  'きせきのタネ': 'くさ', 'きせきのたね': 'くさ', 'とけないこおり': 'こおり', 'くろおび': 'かくとう',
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

/** ジュエル（5325/4096 ≒ 1.3倍、威力段階） */
const TYPE_GEM_ITEMS: Record<string, TypeName> = {
  'ノーマルジュエル': 'ノーマル',
  'ほのおのジュエル': 'ほのお', 'みずのジュエル': 'みず', 'でんきのジュエル': 'でんき',
  'くさのジュエル': 'くさ', 'こおりのジュエル': 'こおり', 'かくとうジュエル': 'かくとう',
  'どくのジュエル': 'どく', 'じめんのジュエル': 'じめん', 'ひこうのジュエル': 'ひこう',
  'エスパージュエル': 'エスパー', 'むしのジュエル': 'むし', 'いわのジュエル': 'いわ',
  'ゴーストジュエル': 'ゴースト', 'ドラゴンジュエル': 'ドラゴン', 'あくのジュエル': 'あく',
  'はがねのジュエル': 'はがね', 'ようせいジュエル': 'フェアリー', 'フェアリージュエル': 'フェアリー',
}

/** そうだいしょう: 倒れた味方の数 → 威力補正（Showdown `supremeoverlord` の powMod） */
const SUPREME_OVERLORD_MODS = [4096, 4506, 4915, 5325, 5734, 6144] as const

/** 威力段階の補正を決めるために calculateDamage で先に解決しておく値 */
interface PowerContext {
  /** スキン・ウェザーボール・だいちのはどう適用後の技タイプ */
  moveType: TypeName
  /** だいちのはどうがフィールドでタイプ変化中（スキン特性の×1.2を抑止する） */
  terrainPulseActive: boolean
  /** 技の使用者が接地しているか（フィールドの威力強化の条件） */
  attackerGrounded: boolean
  /** 技を受ける側が接地しているか（フィールドの威力軽減の条件） */
  defenderGrounded: boolean
}

/**
 * 威力段階の補正（Showdown の onBasePower → chainModify）を @smogon/calc `calculateBPModsSMSSSV`
 * と同じ順序で列挙する。連結は呼び出し側で 1 回だけ行う
 */
function collectBasePowerMods(input: DamageCalcInput, basePower: number, ctx: PowerContext): number[] {
  const { move, attackerAbility, attackerItem, defenderAbility, field } = input
  const { moveType } = ctx
  const mods: number[] = []

  // Gのちから: じゅうりょく中は威力1.5倍（技自身の onBasePower）
  if (move.special === 'grav-apple' && field.isGravity) mods.push(6144)

  // フィールド: 強化は使用者が接地 / 軽減は受ける側が接地（Gen 8+ は 5325/4096 ≒ 1.3倍）
  if (ctx.attackerGrounded) {
    if ((field.terrain === 'エレキ' && moveType === 'でんき') ||
        (field.terrain === 'グラス' && moveType === 'くさ') ||
        (field.terrain === 'サイコ' && moveType === 'エスパー')) {
      mods.push(5325)
    }
  }
  if (ctx.defenderGrounded) {
    if ((field.terrain === 'ミスト' && moveType === 'ドラゴン') ||
        (field.terrain === 'グラス' &&
         (move.name === 'じしん' || move.name === 'じならし' || move.name === 'マグニチュード'))) {
      mods.push(2048)
    }
  }

  // ×1.5 群: テクニシャン（解決後の基本威力 60 以下）・メガランチャー・がんじょうあご・
  // はがねのせいしん・きれあじ・ねつぼうそう
  if ((attackerAbility === 'テクニシャン' && basePower <= 60) ||
      (attackerAbility === 'メガランチャー' && move.flags.pulse) ||
      (attackerAbility === 'がんじょうあご' && move.flags.bite) ||
      (attackerAbility === 'はがねのせいしん' && moveType === 'はがね') ||
      (attackerAbility === 'きれあじ' && move.flags.slice) ||
      (attackerAbility === 'ねつぼうそう' && input.attackerStatus === 'やけど' && move.category === '特殊')) {
    mods.push(6144)
  }
  // どくぼうそう: どく/もうどく状態で物理技の威力2倍
  // （Champions 仕様。本編は 1.5倍。Showdown champions mod の toxicboost は chainModify(2)）
  if (attackerAbility === 'どくぼうそう' &&
      (input.attackerStatus === 'どく' || input.attackerStatus === 'もうどく') &&
      move.category === '物理') {
    mods.push(8192)
  }
  // じゅうでん: 次の電気技の威力2倍（エレキスキン変換後の判定も含む）
  if (input.attackerChargeActive && moveType === 'でんき') mods.push(8192)

  // フェアリーオーラ: 攻撃側・防御側どちらが持っていても 1 回だけ 5448/4096（≒1.33倍）
  if ((attackerAbility === 'フェアリーオーラ' || defenderAbility === 'フェアリーオーラ') &&
      moveType === 'フェアリー') {
    mods.push(5448)
  }

  // ×1.3 群: ちからずく（追加効果あり）・すなのちから（すなあらし中 いわ/はがね/じめん）・
  // かたいツメ（接触技）・パンクロック（音技）。すなのちからは実際の場の天候で判定
  if ((attackerAbility === 'ちからずく' && move.hasSecondaryEffect) ||
      (attackerAbility === 'すなのちから' && field.weather === 'すなあらし' &&
       (moveType === 'いわ' || moveType === 'はがね' || moveType === 'じめん')) ||
      (attackerAbility === 'かたいツメ' && move.flags.contact) ||
      (attackerAbility === 'パンクロック' && move.flags.sound)) {
    mods.push(5325)
  }

  // スキン特性: ノーマル→他タイプ変換 + 威力 4915/4096（≒1.2倍）
  // だいちのはどうがフィールドでタイプ変化している場合、変換はフィールド側が行うため×1.2は乗らない
  if (resolveSkinType(attackerAbility) !== null &&
      move.type === 'ノーマル' && move.special !== 'weather-ball' && !ctx.terrainPulseActive) {
    mods.push(4915)
  }
  // すてみ（反動技）・てつのこぶし（パンチ技）: 4915/4096（≒1.2倍）
  if ((attackerAbility === 'すてみ' && move.flags.recoil) ||
      (attackerAbility === 'てつのこぶし' && move.flags.punch)) {
    mods.push(4915)
  }

  // かんそうはだ（防御側）: ほのお技の威力 1.25倍（かたやぶり系で貫通）
  if (defenderAbility === 'かんそうはだ' && moveType === 'ほのお' && !isMoldBreaker(attackerAbility)) {
    mods.push(5120)
  }

  // そうだいしょう: 倒れた味方の数に応じて威力上昇（手動入力。本ツールは最大 2 体まで）
  if (attackerAbility === 'そうだいしょう' && input.attackerSupremeOverlordBoost) {
    const fallen = Math.min(5, Math.max(0, Math.floor(input.attackerSupremeOverlordBoost)))
    mods.push(SUPREME_OVERLORD_MODS[fallen])
  }

  // 持ち物（攻撃側）: ジュエル 5325 / タイプ強化 4915 / ちからのハチマキ・ものしりメガネ 4505 /
  // パンチグローブ 4506
  if (attackerItem) {
    if (TYPE_GEM_ITEMS[attackerItem] === moveType) {
      mods.push(5325)
    } else if (TYPE_BOOST_ITEMS[attackerItem] === moveType) {
      mods.push(4915)
    } else if ((attackerItem === 'ちからのハチマキ' && move.category === '物理') ||
               (attackerItem === 'ものしりメガネ' && move.category === '特殊')) {
      mods.push(4505)
    } else if (attackerItem === 'パンチグローブ' && move.flags.punch) {
      mods.push(4506)
    }
  }

  return mods
}

/**
 * 基本威力に威力段階の補正（Showdown の onBasePower）を連結して 1 回だけ掛けた最終威力。
 * `max(1, pokeRound(基本威力 × 連結補正 / 4096))`（@smogon/calc `calculateBasePowerSMSSSV` と同じ）
 */
function resolvePower(input: DamageCalcInput, basePower: number, ctx: PowerContext): number {
  if (basePower === 0) return 0
  const chain = chainModifiers(collectBasePowerMods(input, basePower, ctx))
  if (chain === 4096) return basePower
  return Math.max(1, applyModifier4096(basePower, chain))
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

  // はりきり: 物理攻撃1.5倍。Showdown では chainModify ではなく `modify(atk, 1.5)` で
  // 実数値を直接書き換えるため、連結補正より先に 1 回丸める
  if (attackerAbility === 'はりきり' && move.category === '物理') {
    atk = pokeRound(atk * 1.5)
  }

  // 攻撃段階の補正（Showdown の onModifyAtk / onModifySpA → chainModify）。
  // @smogon/calc `calculateAtModsSMSSSV` と同じ順序で列挙し、1 回だけ連結して丸める
  const atMods: number[] = []
  // 特性の天候判定は実際の場の天候を使う（メガソーラーは持ち主の「技」にだけ晴れを適用する）
  const fieldWeather = input.field.weather
  if (attackerAbility === 'サンパワー' && fieldWeather === 'はれ' && move.category === '特殊') {
    atMods.push(6144)
  }
  // こんじょう: 状態異常時に物理攻撃1.5倍
  if (attackerAbility === 'こんじょう' && input.attackerStatus !== null && move.category === '物理') {
    atMods.push(6144)
  }
  // HP1/3以下で発動するピンチ特性・はりこみ（手動トグル）。タイプはスキン等の変換後で判定
  if (input.attackerAbilityActivated) {
    if ((attackerAbility === 'げきりゅう' && resolvedMoveType === 'みず') ||
        (attackerAbility === 'もうか' && resolvedMoveType === 'ほのお') ||
        (attackerAbility === 'しんりょく' && resolvedMoveType === 'くさ') ||
        (attackerAbility === 'むしのしらせ' && resolvedMoveType === 'むし')) {
      atMods.push(6144)
    }
    // はりこみ: 交代直後の相手に対して攻撃・特攻2倍（Showdown も攻撃実数値補正で実装）
    if (attackerAbility === 'はりこみ') atMods.push(8192)
  }
  // もらいび: ほのお技を受けて発動した後、ほのお技の攻撃・特攻 1.5 倍（Showdown も攻撃実数値補正）。
  // 「ほのお威力アップ状態」はメガシンカ後も引き継がれる（2026/12/2 調整）ため、
  // 特性がもらいびでなくても attackerFlashFireBoosted なら適用する。両方立っていても 1 回だけ
  if (isFlashFireBoostActive(attackerAbility, input.attackerAbilityActivated, input.attackerFlashFireBoosted) &&
      resolvedMoveType === 'ほのお') {
    atMods.push(6144)
  }
  // ほのおのたてがみ: ほのお技の攻撃・特攻 1.5倍（Showdown `firemane` は onModifyAtk/onModifySpA）
  if (attackerAbility === 'ほのおのたてがみ' && resolvedMoveType === 'ほのお') atMods.push(6144)
  // タイプ別の攻撃実数値強化（自分の A/C を参照する技のみ。Showdown も ModifyAtk/ModifySpA で実装）
  if (atkOwner === 'attacker' && (atkStat === 'atk' || atkStat === 'spa')) {
    // りゅうのあぎと: ドラゴン技 1.5倍 / いわはこび: いわ技 1.5倍
    if ((attackerAbility === 'りゅうのあぎと' && resolvedMoveType === 'ドラゴン') ||
        (attackerAbility === 'いわはこび' && resolvedMoveType === 'いわ')) {
      atMods.push(6144)
    }
    // トランジスタ: でんき技 5325/4096（≒1.3倍。Gen 9 仕様。Gen 8 までは 1.5倍）
    if (attackerAbility === 'トランジスタ' && resolvedMoveType === 'でんき') atMods.push(5325)
  }
  // すいほう（攻撃側）: みず技の攻撃・特攻 2倍
  if (attackerAbility === 'すいほう' && resolvedMoveType === 'みず') atMods.push(8192)
  // ちからもち / ヨガパワー: 物理技の攻撃 2倍
  if ((attackerAbility === 'ちからもち' || attackerAbility === 'ヨガパワー') && move.category === '物理') {
    atMods.push(8192)
  }

  // 防御側の特性で攻撃側の攻撃・特攻を半減（Showdown の onSourceModifyAtk/SpA）。かたやぶり系で貫通
  if (!isMoldBreaker(attackerAbility)) {
    const defenderAbility = input.defenderAbility
    // あついしぼう: ほのお/こおり技 / すいほう（防御側）: ほのお技
    if ((defenderAbility === 'あついしぼう' && (resolvedMoveType === 'ほのお' || resolvedMoveType === 'こおり')) ||
        (defenderAbility === 'すいほう' && resolvedMoveType === 'ほのお')) {
      atMods.push(2048)
    }
    // たいねつ: ほのお技（Gen 9 は攻撃側の攻撃・特攻を半減）
    if (defenderAbility === 'たいねつ' && resolvedMoveType === 'ほのお') atMods.push(2048)
  }

  // わざわい系: 相手の特性が参照中の攻撃ステータスを 0.75 倍（同特性同士は無効）
  const ruin = atkOwner === 'attacker'
    ? ruinMultiplier(atkStat, attackerAbility, input.defenderAbility)
    : ruinMultiplier(atkStat, input.defenderAbility, attackerAbility)
  if (ruin !== 1) atMods.push(3072)
  // こだいかっせい/クォークチャージ（攻撃側）: 最も高いステータスが参照中の攻撃実数値なら 5325/4096
  if (atkOwner === 'attacker' &&
      isParadoxAbilityActive(attackerAbility, input.attackerAbilityActivated, attackerItem,
                             fieldWeather, input.field.terrain) &&
      resolveParadoxBoostStat(input.attackerRawStats ?? attackerStats) === atkStat) {
    atMods.push(5325)
  }

  // 持ち物補正（攻撃側）
  // でんきだま: ピカチュウ専用、物理・特殊どちらも攻撃実数値2倍（Gen4+）
  if (attackerItem === 'でんきだま' && input.attackerName === 'ピカチュウ') atMods.push(8192)
  if ((attackerItem === 'こだわりハチマキ' && move.category === '物理') ||
      (attackerItem === 'こだわりメガネ' && move.category === '特殊')) {
    atMods.push(6144)
  }

  const chain = chainModifiers(atMods)
  return chain === 4096 ? atk : Math.max(1, applyModifier4096(atk, chain))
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

  // 砂嵐時の岩タイプ特防1.5倍 / 雪時の氷タイプ防御1.5倍
  // Showdown では chainModify ではなく `modify(stat, 1.5)` で実数値を直接書き換えるため、
  // 連結補正より先に 1 回丸める。
  // 実際の場の天候で判定する（攻撃側のメガソーラーは防御側の天候補正を変えない）
  const fieldWeather = input.field.weather
  if (fieldWeather === 'すなあらし' && effectiveDefStat === 'spd' && input.defenderTypes?.includes('いわ')) {
    def = pokeRound(def * 1.5)
  }
  if (fieldWeather === 'ゆき' && effectiveDefStat === 'def' && input.defenderTypes?.includes('こおり')) {
    def = pokeRound(def * 1.5)
  }

  // 防御段階の補正（Showdown の onModifyDef / onModifySpD → chainModify）。
  // @smogon/calc `calculateDfModsSMSSSV` と同じ順序で列挙し、1 回だけ連結して丸める。
  // （もふもふの接触技半減は防御補正ではなく最終補正。applyFinalModifiers を参照）
  const dfMods: number[] = []
  // かたやぶり系は防御側の防御補正特性（ふしぎなうろこ・ファーコート・くさのけがわ）を貫通する
  const defenseAbilitySuppressed = isMoldBreaker(input.attackerAbility)
  if (!defenseAbilitySuppressed && effectiveDefStat === 'def') {
    // ふしぎなうろこ: 状態異常時に防御1.5倍（statusフィールドから自動判定）
    if (defenderAbility === 'ふしぎなうろこ' && input.defenderStatus !== null) dfMods.push(6144)
    // くさのけがわ: グラスフィールド中は防御実数値1.5倍
    if (defenderAbility === 'くさのけがわ' && input.field.terrain === 'グラス') dfMods.push(6144)
    // ファーコート: 防御実数値2倍
    if (defenderAbility === 'ファーコート') dfMods.push(8192)
  }
  // わざわいのつるぎ/たま: 攻撃側が持つと防御側の B/D を 0.75 倍（同特性同士は無効・かたやぶり貫通不可）
  if (ruinMultiplier(effectiveDefStat, defenderAbility, input.attackerAbility) !== 1) dfMods.push(3072)
  // こだいかっせい/クォークチャージ（防御側）: 最も高いステータスが参照中の防御実数値なら 5325/4096
  // （Showdown `protosynthesis` / `quarkdrive` の onModifyDef/SpD は [5325, 4096]）
  if (isParadoxAbilityActive(defenderAbility, input.defenderAbilityActivated, defenderItem,
                             fieldWeather, input.field.terrain) &&
      resolveParadoxBoostStat(input.defenderRawStats ?? defenderStats) === effectiveDefStat) {
    dfMods.push(5325)
  }
  // 持ち物補正（防御側）
  if (defenderItem === 'しんかのきせき') dfMods.push(6144)
  if (defenderItem === 'とつげきチョッキ' && effectiveDefStat === 'spd') dfMods.push(6144)

  const chain = chainModifiers(dfMods)
  return chain === 4096 ? def : Math.max(1, applyModifier4096(def, chain))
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
 * Gen9 ダメージ計算式 + Champions 仕様（16段階乱数・どくぼうそう ×2・まもる貫通 ×0.25 等）
 *
 * 補正は Showdown / @smogon/calc と同じ段階に分けて、段階ごとに 4096 分率で連結し 1 回だけ丸める:
 *   1. 威力段階（onBasePower）: resolvePower
 *   2. 攻撃段階（onModifyAtk/SpA）: resolveAtk
 *   3. 防御段階（onModifyDef/SpD）: resolveDef
 *   4. 基本ダメージ → 天候 → 急所 → 乱数 → タイプ一致 → タイプ相性 → やけど
 *   5. 最終補正（onModifyDamage）: applyFinalModifiers
 *   6. Champions / 本ツール固有の後置補正: きょけんとつげき ×2 → まもる貫通 ×0.25 → 最低 1
 * Champions仕様: 16段階乱数ロール（85〜100）すべてを返す
 */
export function calculateDamage(input: DamageCalcInput): DamageResult {
  const { move, attackerAbility, defenderAbility,
          attackerStatus, defenderStats, field, isCritical = false } = input
  const effectiveCritical =
    isCritical && defenderAbility !== 'シェルアーマー' && defenderAbility !== 'カブトアーマー'

  const moveType = resolveMoveType(input)
  const attackerGrounded = resolveInputAttackerGrounded(input)
  // だいちのはどうがフィールドでタイプ変化している間、スキン特性は何もしない（×1.2も乗らない）
  const terrainPulseActive = isTerrainPulseActive({
    moveSpecial: move.special,
    terrain: field.terrain,
    attackerGrounded,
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
  // フィールドの軽減（ミストのドラゴン・グラスのじしん系）は受ける側の接地が条件
  // （ひこう/ふゆう/ふうせんは非接地。かたやぶり系の技の間は ふゆう が無視されるため接地扱い:
  //   Showdown `Pokemon#isGrounded` の `!this.battle.suppressingAbility(this)`）
  const defenderGroundedForTerrain = grounded || resolveAttackerGrounded({
    types: effectiveDefenderTypes,
    ability: isMoldBreaker(attackerAbility) ? '' : defenderAbility,
    item: input.defenderItem,
    isGravity: field.isGravity,
  })

  const basePower = resolveInputBasePower(input)
  const power = resolvePower(input, basePower, {
    moveType,
    terrainPulseActive,
    attackerGrounded,
    defenderGrounded: defenderGroundedForTerrain,
  })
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

  // ===== 乱数前の補正 =====
  let damage = baseDamage

  // 1. 天候補正（メガソーラーは持ち主自身の技にだけ晴れを適用）
  damage = applyWeatherModifier(damage, moveType, resolveEffectiveWeather({
    weather: input.field.weather,
    attackerAbility: input.attackerAbility,
  }), defenderAbility)

  // 2. 急所補正（1.5倍・切り捨て）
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

  // 最終補正（onModifyDamage）の連結値もロールに依存しないため 1 回だけ解決
  const finalChain = chainModifiers(collectFinalMods(input, moveType, typeEff, effectiveCritical))

  // タイプ一致補正 (STAB)
  // へんげんじざい: 技タイプ=自分のタイプになるため常にSTAB
  // ただし attackerProteanStab=false のときはSTABを乗せない（可変STAB）
  const proteanActive = isProteanLike(attackerAbility) && input.attackerAbilityActivated
  const hasSTAB = proteanActive
    ? (input.attackerProteanStab ?? true)
    : input.attackerTypes.includes(moveType)

  // やけど補正（物理技0.5倍）
  // からげんきはやけどでも威力上昇（2倍）して減衰なし
  const isFacade = move.special === 'facade'
  const gutsActive = attackerAbility === 'こんじょう' && attackerStatus !== null
  const applyBurn = attackerStatus === 'やけど' && move.category === '物理' && !isFacade && !gutsActive

  // 4〜9 の補正はロールごとに適用
  const finalRolls = rolls.map(roll => {
    let d = roll

    // 4. タイプ一致補正 (STAB)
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

    // 6. やけど補正
    if (applyBurn) {
      d = pokeRound(d * 0.5)
    }

    // 7. 最終補正（壁・いろめがね・マルチスケイル・いのちのたま・半減実 等を連結して 1 回だけ）
    if (finalChain !== 4096) {
      d = applyModifier4096(d, finalChain)
    }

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

/** メトロノーム（持ち物）の連続使用回数 → 最終補正（Showdown `metronome` の dmgMod） */
const METRONOME_ITEM_MODS = [4096, 4915, 5734, 6553, 7372, 8192] as const

/**
 * 最終補正（Showdown の onModifyDamage / onSourceModifyDamage / onAnyModifyDamage → chainModify）を
 * @smogon/calc `calculateFinalModsSMSSSV` と同じ順序で列挙する。連結は呼び出し側で 1 回だけ行う。
 * （きょけんとつげき ×2・まもる貫通 ×0.25 はこの後に別途掛ける）
 */
function collectFinalMods(
  input: DamageCalcInput,
  moveType: TypeName,
  typeEff: number,
  effectiveCritical: boolean,
): number[] {
  const { attackerAbility, attackerItem, defenderAbility, defenderItem, move, field } = input
  const mods: number[] = []
  // かたやぶり系は防御側の被ダメ軽減特性（マルチスケイル・もふもふ・フィルター 等）を貫通する
  const defenderAbilitySuppressed = isMoldBreaker(attackerAbility)

  // 壁補正（急所時・すりぬけ時は壁無効。シングルは 0.5 倍）
  if (!effectiveCritical && !ignoresScreens(attackerAbility)) {
    if (field.isAuroraVeil ||
        (field.isReflect && move.category === '物理') ||
        (field.isLightScreen && move.category === '特殊')) {
      mods.push(2048)
    }
  }

  // いろめがね: いまひとつの技のダメージ 2倍
  if (attackerAbility === 'いろめがね' && typeEff < 1 && typeEff > 0) mods.push(8192)

  // マルチスケイル/ファントムガード: HP満タン時ダメージ0.5倍（手動トグルで有効化）。
  // ファントムガードはかたやぶり系で貫通されない
  if (input.defenderAbilityActivated &&
      ((defenderAbility === 'マルチスケイル' && !defenderAbilitySuppressed) ||
       defenderAbility === 'ファントムガード')) {
    mods.push(2048)
  }

  if (!defenderAbilitySuppressed) {
    // もふもふ・はどうのぼうご: 接触技のダメージ0.5倍
    // パンクロック（防御側）: 音技のダメージ0.5倍 / こおりのりんぷん: 特殊技のダメージ0.5倍
    if (((defenderAbility === 'もふもふ' || defenderAbility === 'ふわふわもうふ' ||
          defenderAbility === 'はどうのぼうご') && move.flags.contact) ||
        (defenderAbility === 'パンクロック' && move.flags.sound) ||
        (defenderAbility === 'こおりのりんぷん' && move.category === '特殊')) {
      mods.push(2048)
    }
    // フィルター / ハードロック: 効果抜群のダメージ 0.75倍
    if ((defenderAbility === 'フィルター' || defenderAbility === 'ハードロック') && typeEff > 1) {
      mods.push(3072)
    }
    // もふもふ: ほのお技のダメージ 2倍
    if (defenderAbility === 'もふもふ' && moveType === 'ほのお') mods.push(8192)
  }

  // 持ち物補正（攻撃側）: たつじんのおび 4915 / いのちのたま 5324 / メトロノーム
  if (attackerItem === 'たつじんのおび' && typeEff > 1) {
    mods.push(4915)
  } else if (attackerItem === 'いのちのたま') {
    mods.push(5324)
  } else if (attackerItem === 'メトロノーム') {
    // 本ツールは「倍率」（1.0〜2.0、0.2刻み）で指定するため連続回数に換算する
    const multiplier = Math.min(2, Math.max(1, input.attackerMetronomeMultiplier ?? 1))
    mods.push(METRONOME_ITEM_MODS[Math.round((multiplier - 1) * 5)])
  }

  // 半減実
  // - 通常: 該当タイプ かつ 効果抜群（typeEff > 1）のとき 0.5 倍
  // - ホズのみ（ノーマル半減）のみ例外: 効果抜群でなくても発動
  // - skipHalfBerry: 連続技・おやこあいの2発目以降は消費済みのためスキップ
  if (!input.skipHalfBerry && wouldHalfBerryActivate(defenderItem, moveType, typeEff)) {
    mods.push(2048)
  }

  return mods
}
