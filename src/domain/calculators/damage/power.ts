import { resolveBasePower, resolveDisplayBasePower, terrainWeatherBasePowerMod } from '@/domain/calculators/MovePowerResolution'
import { resolveSkinType } from '@/domain/calculators/MoveResolution'
import { getItemTypeBoost } from '@/domain/constants/itemTypeBoost'
import type { DamageCalcInput } from './input'
import { isMoldBreaker } from './abilities'
import { applyModifier4096, chainModifiers } from './modifiers'
import type { PowerContext } from './matchup'
import { resolveInputAttackerGrounded } from './matchup'

/**
 * 技の基本威力を解決（特殊技を含む）。
 * 共有実装 `MovePowerResolution.resolveBasePower` に委譲し、UI 表示と同じ値を返す。
 */
export function resolveInputBasePower(input: DamageCalcInput, ctx?: Pick<PowerContext, 'defenderGrounded'>): number {
  return resolveBasePower({
    ...input,
    isAttackerTailwind: input.field.isAttackerTailwind,
    isDefenderTailwind: input.field.isDefenderTailwind,
    weather: input.field.weather,
    terrain: input.field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
    defenderGrounded: ctx?.defenderGrounded,
  })
}

/**
 * UI の威力バッジ用の威力（ワイドフォース サイコフィールド下 120 など、技自身の倍率を反映）。
 */
export function resolveInputDisplayBasePower(input: DamageCalcInput, ctx: PowerContext): number {
  return resolveDisplayBasePower({
    ...input,
    isAttackerTailwind: input.field.isAttackerTailwind,
    isDefenderTailwind: input.field.isDefenderTailwind,
    weather: input.field.weather,
    terrain: input.field.terrain,
    attackerGrounded: resolveInputAttackerGrounded(input),
    defenderGrounded: ctx.defenderGrounded,
  })
}

/** そうだいしょう: 倒れた味方の数 → 威力補正（Showdown `supremeoverlord` の powMod） */
const SUPREME_OVERLORD_MODS = [4096, 4506, 4915, 5325, 5734, 6144] as const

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

  // ワイドフォース / ミストバースト（×1.5）・ソーラービーム / ソーラーブレード（悪天候 ×0.5）
  const terrainWeatherMod = terrainWeatherBasePowerMod({
    ...input,
    weather: field.weather,
    terrain: field.terrain,
    attackerGrounded: ctx.attackerGrounded,
  })
  if (terrainWeatherMod !== 4096) mods.push(terrainWeatherMod)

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
    const boost = getItemTypeBoost(attackerItem)
    if (boost?.type === moveType) {
      mods.push(boost.modifier)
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
export function resolvePower(input: DamageCalcInput, basePower: number, ctx: PowerContext): number {
  if (basePower === 0) return 0
  const chain = chainModifiers(collectBasePowerMods(input, basePower, ctx))
  if (chain === 4096) return basePower
  return Math.max(1, applyModifier4096(basePower, chain))
}
