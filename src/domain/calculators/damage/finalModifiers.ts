import type { TypeName } from '@/domain/models/Pokemon'
import { ignoresScreens } from '@/domain/calculators/SubstituteBypass'
import type { DamageCalcInput } from './input'
import { isMoldBreaker } from './abilities'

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

/** メトロノーム（持ち物）の連続使用回数 → 最終補正（Showdown `metronome` の dmgMod） */
const METRONOME_ITEM_MODS = [4096, 4915, 5734, 6553, 7372, 8192] as const

/**
 * 最終補正（Showdown の onModifyDamage / onSourceModifyDamage / onAnyModifyDamage → chainModify）を
 * @smogon/calc `calculateFinalModsSMSSSV` と同じ順序で列挙する。連結は呼び出し側で 1 回だけ行う。
 * （きょけんとつげき ×2・まもる貫通 ×0.25 はこの後に別途掛ける）
 */
export function collectFinalMods(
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
