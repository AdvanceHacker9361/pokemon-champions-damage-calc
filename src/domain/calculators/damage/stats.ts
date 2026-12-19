import type { ComputedStats, Weather, TypeName } from '@/domain/models/Pokemon'
import type { BattleField } from '@/domain/models/BattleField'
import { resolveSpecialMove } from '@/domain/calculators/SpecialMoveCalc'
import type { DamageCalcInput } from './input'
import { isMoldBreaker, isFlashFireBoostActive } from './abilities'
import { pokeRound, applyModifier4096, chainModifiers } from './modifiers'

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

type StatOverrides = ReturnType<typeof resolveSpecialMove>

/** 特殊技の参照先を攻撃・防御で共有する。 */
export function resolveStats(input: DamageCalcInput, moveType: TypeName) {
  const { move, attackerStats, defenderStats } = input
  const overrides = move.special
    ? resolveSpecialMove({
        tag: move.special,
        attackerStats,
        defenderStats,
        defenderWeight: input.defenderWeight,
        attackerStatus: input.attackerStatus,
        originalPower: move.power ?? 0,
      })
    : {}
  return {
    atk: resolveAtk(input, moveType, overrides),
    def: resolveDef(input, overrides),
  }
}

/** 攻撃実数値を解決 */
function resolveAtk(input: DamageCalcInput, resolvedMoveType: TypeName, overrides: StatOverrides): number {
  const { move, attackerStats, attackerAbility, attackerItem } = input

  // ボディプレスは自分のB、イカサマは相手のAを参照する
  const atkStat = overrides.effectiveAtkStat ?? (move.category === '物理' ? 'atk' : 'spa')
  const atkOwner = overrides.effectiveAtkOwner ?? 'attacker'
  let atk = overrides.effectiveAtk ?? attackerStats[atkStat]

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
function resolveDef(input: DamageCalcInput, overrides: StatOverrides): number {
  const { move, defenderStats, defenderAbility, defenderItem } = input
  const effectiveDefStat = overrides.effectiveDefStat ?? (move.category === '物理' ? 'def' : 'spd')
  let def = overrides.effectiveDef ?? defenderStats[effectiveDefStat]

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
  // （もふもふの接触技半減は防御補正ではなく最終補正。collectFinalMods を参照）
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
