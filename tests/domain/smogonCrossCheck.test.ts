/**
 * @smogon/calc（Gen 9 / `calculateSMSSSV`）とのクロスチェック。
 *
 * 補正を Showdown と同じ段階（威力・攻撃・防御・乱数前・最終）に分けて 4096 分率で連結しているかを、
 * 16 段階すべての乱数ロールの完全一致で検証する。
 *
 * - ステータス: Champions の SP（0〜32）は「Lv50・個体値31・努力値 = SP0 → 0 / SP≥1 → 8·SP−4」の
 *   本編実数値と一致する（HP = 種族値 + SP + 75、他 = 種族値 + SP + 20 → 性格補正）。
 *   各ケースで両者の実数値が一致することを先に確認してからロールを比べる。
 * - 種族は @smogon/calc 側を `Mew` の種族値・タイプ上書きで表し、種族名に依存する効果（でんきだま・
 *   しんかのきせき）だけ実名を使う。
 * - 技はこのリポジトリの moves.json（Champions データ）を使い、@smogon/calc 側は英名で引いたうえで威力だけ
 *   リポジトリ値で上書きする。分類・タイプ・各フラグ・追加効果の有無・反動の有無が食い違う技は
 *   データの差でありメカニクスの比較にならないため、ハーネスが失敗させる（`assertSameMoveData`）。
 *
 * 比較対象外（Champions 固有ルール、または @smogon/calc の表現が異なるもの）は、それぞれ理由を付けて
 * このファイル末尾の「比較対象外」に列挙し、ケース表には入れない。
 */
import { describe, it, expect } from 'vitest'
import { calculate, Generations, Pokemon, Move, Field } from '@smogon/calc'
import { executeDamageCalculation } from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { calculateStats } from '@/application/usecases/CalculateStatsUseCase'
import type { StatNatures } from '@/application/usecases/CalculateStatsUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { AbilityRepository } from '@/data/repositories/AbilityRepository'
import { ItemRepository } from '@/data/repositories/ItemRepository'
import type { MoveData } from '@/domain/models/Move'
import type { BaseStats, StatKey, StatusCondition, TypeName, Weather, TerrainField } from '@/domain/models/Pokemon'
import type { SpDistribution } from '@/domain/models/StatPoints'
import { createDefaultBattleField } from '@/domain/models/BattleField'

const GEN = Generations.get(9)

// ─────────────────────────────────────────────────────────────
// 名前の対応表
// ─────────────────────────────────────────────────────────────
const TYPE_EN: Record<TypeName, string> = {
  'ノーマル': 'Normal', 'ほのお': 'Fire', 'みず': 'Water', 'でんき': 'Electric', 'くさ': 'Grass',
  'こおり': 'Ice', 'かくとう': 'Fighting', 'どく': 'Poison', 'じめん': 'Ground', 'ひこう': 'Flying',
  'エスパー': 'Psychic', 'むし': 'Bug', 'いわ': 'Rock', 'ゴースト': 'Ghost', 'ドラゴン': 'Dragon',
  'あく': 'Dark', 'はがね': 'Steel', 'フェアリー': 'Fairy',
}
const STATUS_EN: Record<Exclude<StatusCondition, null>, 'brn' | 'psn' | 'tox' | 'par' | 'slp' | 'frz'> = {
  'やけど': 'brn', 'どく': 'psn', 'もうどく': 'tox', 'まひ': 'par', 'ねむり': 'slp',
}
const WEATHER_EN: Record<Exclude<Weather, null>, 'Sun' | 'Rain' | 'Sand' | 'Snow'> = {
  'はれ': 'Sun', 'あめ': 'Rain', 'すなあらし': 'Sand', 'ゆき': 'Snow',
}
const TERRAIN_EN: Record<Exclude<TerrainField, null>, 'Electric' | 'Grassy' | 'Psychic' | 'Misty'> = {
  'エレキ': 'Electric', 'グラス': 'Grassy', 'サイコ': 'Psychic', 'ミスト': 'Misty',
}
/** リポジトリの nameEn が Showdown 表記と異なる特性 */
const ABILITY_EN_OVERRIDES: Record<string, string> = {
  'フェアリースキン': 'Pixilate',
  'ファントムガード': 'Shadow Shield',
}
/** 性格 → 上昇/下降ステータス */
const NATURES = {
  Hardy: [null, null], Adamant: ['atk', 'spa'], Modest: ['spa', 'atk'], Bold: ['def', 'atk'],
  Calm: ['spd', 'atk'], Impish: ['def', 'spa'], Careful: ['spd', 'spa'], Jolly: ['spe', 'spa'],
  Timid: ['spe', 'atk'],
} as const satisfies Record<string, readonly [StatKey | null, StatKey | null]>
type NatureName = keyof typeof NATURES

function abilityEn(ja: string): string {
  if (ABILITY_EN_OVERRIDES[ja]) return ABILITY_EN_OVERRIDES[ja]
  const rec = AbilityRepository.findByName(ja)
  if (!rec) throw new Error(`特性が見つからない: ${ja}`)
  return rec.nameEn
}
function itemEn(ja: string): string {
  const rec = ItemRepository.findByName(ja)
  if (!rec) throw new Error(`持ち物が見つからない: ${ja}`)
  return rec.nameEn
}

// ─────────────────────────────────────────────────────────────
// ケース定義
// ─────────────────────────────────────────────────────────────
type RankKey = 'atk' | 'def' | 'spa' | 'spd'

interface SideSpec {
  /** @smogon/calc の種族名（既定 Mew。種族名依存の効果のときだけ実名） */
  species?: string
  /** リポジトリ側の日本語種族名（でんきだま判定用） */
  speciesJa?: string
  base: BaseStats
  types: TypeName[]
  sp: Partial<SpDistribution>
  nature: NatureName
  ability?: string
  item?: string
  status?: StatusCondition
  ranks?: Partial<Record<RankKey, number>>
  /** ピンチ特性・はりこみ・もらいび・マルチスケイル等の発動 */
  activated?: boolean
  /** そうだいしょう: 倒れた味方の数 */
  fallen?: number
  /** けたぐり・ヘビーボンバー用の体重 */
  weight?: number
}

interface FieldSpec {
  weather?: Weather
  terrain?: TerrainField
  reflect?: boolean
  lightScreen?: boolean
  auroraVeil?: boolean
  gravity?: boolean
}

interface CrossCase {
  label: string
  move: string
  attacker: SideSpec
  defender: SideSpec
  field: FieldSpec
  crit: boolean
  charge: boolean
  metronome?: number
}

type SidePatch = Partial<SideSpec>

interface Feature {
  label: string
  move: string
  attacker?: SidePatch
  defender?: SidePatch
  field?: FieldSpec
  crit?: boolean
  charge?: boolean
  metronome?: number
  /** 使うステータス配分（既定: 技の分類に応じた 3 種すべて） */
  variants?: VariantId[]
}

const B = (hp: number, atk: number, def: number, spa: number, spd: number, spe: number): BaseStats =>
  ({ hp, atk, def, spa, spd, spe })

type VariantId = 'A' | 'B' | 'C'

/** 物理・特殊それぞれ 3 種のステータス配分（性格・SP・ランク補正を変える） */
const VARIANTS: Record<'物理' | '特殊', Record<VariantId, { attacker: SidePatch; defender: SidePatch }>> = {
  '物理': {
    A: {
      attacker: { base: B(80, 130, 80, 60, 80, 100), sp: { hp: 2, atk: 32, spe: 32 }, nature: 'Adamant' },
      defender: { base: B(108, 90, 95, 80, 85, 102), sp: { hp: 32, def: 0 }, nature: 'Hardy' },
    },
    B: {
      attacker: { base: B(95, 85, 70, 60, 70, 90), sp: { atk: 20 }, nature: 'Hardy', ranks: { atk: 1 } },
      defender: { base: B(95, 70, 120, 60, 90, 50), sp: { hp: 32, def: 32 }, nature: 'Impish' },
    },
    C: {
      attacker: { base: B(70, 150, 70, 70, 70, 110), sp: { atk: 32 }, nature: 'Jolly', ranks: { atk: 2 } },
      defender: { base: B(60, 60, 60, 100, 60, 100), sp: { def: 10, spd: 4 }, nature: 'Hardy', ranks: { def: -1 } },
    },
  },
  '特殊': {
    A: {
      attacker: { base: B(80, 60, 80, 130, 80, 100), sp: { hp: 2, spa: 32, spe: 32 }, nature: 'Modest' },
      defender: { base: B(108, 90, 95, 80, 85, 102), sp: { hp: 32, spd: 0 }, nature: 'Hardy' },
    },
    B: {
      attacker: { base: B(95, 60, 70, 95, 70, 90), sp: { spa: 20 }, nature: 'Hardy', ranks: { spa: 1 } },
      defender: { base: B(95, 70, 60, 70, 110, 50), sp: { hp: 32, spd: 32 }, nature: 'Calm' },
    },
    C: {
      attacker: { base: B(70, 70, 70, 150, 70, 110), sp: { spa: 32 }, nature: 'Timid', ranks: { spa: 2 } },
      defender: { base: B(60, 100, 60, 60, 60, 100), sp: { spd: 10, def: 4 }, nature: 'Hardy', ranks: { spd: -1 } },
    },
  },
}

function mergeSide(base: SidePatch, patch: SidePatch | undefined, defaultTypes: TypeName[]): SideSpec {
  const merged: SidePatch = { types: defaultTypes, ...base, ...patch }
  if (!merged.base || !merged.sp || !merged.nature || !merged.types) throw new Error('side spec incomplete')
  return merged as SideSpec
}

function expandFeatures(features: Feature[]): CrossCase[] {
  const out: CrossCase[] = []
  for (const f of features) {
    const move = findMove(f.move)
    const category = move.category === '物理' ? '物理' : '特殊'
    const ids = f.variants ?? (['A', 'B', 'C'] as VariantId[])
    for (const id of ids) {
      const v = VARIANTS[category][id]
      out.push({
        label: `${f.label} [${id}]`,
        move: f.move,
        attacker: mergeSide(v.attacker, f.attacker, ['ノーマル']),
        defender: mergeSide(v.defender, f.defender, ['ノーマル']),
        field: f.field ?? {},
        crit: f.crit ?? false,
        charge: f.charge ?? false,
        metronome: f.metronome,
      })
    }
  }
  return out
}

// ─────────────────────────────────────────────────────────────
// ハーネス
// ─────────────────────────────────────────────────────────────
function findMove(ja: string): MoveData {
  const rec = MoveRepository.findByName(ja)
  if (!rec) throw new Error(`技が見つからない: ${ja}`)
  return rec as MoveData
}

function statNaturesOf(nature: NatureName): StatNatures {
  const [plus, minus] = NATURES[nature]
  const out: StatNatures = {}
  if (plus && plus !== minus) out[plus] = 1.1
  if (minus && plus !== minus) out[minus] = 0.9
  return out
}

function spOf(side: SideSpec): SpDistribution {
  return { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...side.sp }
}

/** SP → 本編の努力値（Lv50・個体値31で同じ実数値になる値） */
function evsOf(side: SideSpec): Record<StatKey, number> {
  const sp = spOf(side)
  const ev = (v: number) => (v <= 0 ? 0 : 8 * v - 4)
  return { hp: ev(sp.hp), atk: ev(sp.atk), def: ev(sp.def), spa: ev(sp.spa), spd: ev(sp.spd), spe: ev(sp.spe) }
}

function toBattleState(side: SideSpec): PokemonBattleState {
  return {
    baseStats: side.base,
    types: side.types,
    sp: spOf(side),
    statNatures: statNaturesOf(side.nature),
    abilityName: side.ability ?? '',
    itemName: side.item ?? null,
    speciesName: side.speciesJa,
    ranks: side.ranks ?? {},
    status: side.status ?? null,
    abilityActivated: side.activated,
    supremeOverlordBoost: side.fallen,
    weight: side.weight,
  }
}

function toSmogonPokemon(side: SideSpec): Pokemon {
  const types = side.types.map(t => TYPE_EN[t])
  const evs = evsOf(side)
  const pinch = side.activated === true &&
    ['げきりゅう', 'もうか', 'しんりょく', 'むしのしらせ'].includes(side.ability ?? '')
  // ピンチ特性の発動は HP 1/3 以下で表す（HP 実数値は 1/3 以下に下げる）
  const maxHp = side.base.hp + spOf(side).hp + 75
  return new Pokemon(GEN, side.species ?? 'Mew', {
    level: 50,
    nature: side.nature,
    evs,
    ability: side.ability ? abilityEn(side.ability) : undefined,
    item: side.item ? itemEn(side.item) : undefined,
    status: side.status ? STATUS_EN[side.status] : '',
    boosts: side.ranks ?? {},
    abilityOn: side.activated === true,
    alliesFainted: side.fallen,
    boostedStat: 'auto',
    curHP: pinch ? Math.floor(maxHp / 3) : undefined,
    overrides: {
      baseStats: side.base,
      types: types as Pokemon['types'],
      weightkg: side.weight ?? 50,
    },
  })
}

function assertSameMoveData(label: string, repo: MoveData, sm: Move): void {
  const f = repo.flags
  const sf = sm.flags
  expect(sm.category, `${label}: 分類`).toBe(repo.category === '物理' ? 'Physical' : 'Special')
  expect(sm.type, `${label}: タイプ`).toBe(TYPE_EN[repo.type])
  const pairs: [boolean, boolean, string][] = [
    [f.contact, !!sf.contact, 'contact'], [f.punch, !!sf.punch, 'punch'], [f.bite, !!sf.bite, 'bite'],
    [f.sound, !!sf.sound, 'sound'], [f.pulse, !!sf.pulse, 'pulse'], [f.slice, !!sf.slicing, 'slice'],
    [f.bullet, !!sf.bullet, 'bullet'],
    [!!repo.hasSecondaryEffect, !!sm.secondaries, 'secondary'],
    [!!f.recoil, !!(sm.recoil || sm.hasCrashDamage), 'recoil'],
  ]
  for (const [a, b, name] of pairs) expect(a, `${label}: フラグ ${name}`).toBe(b)
}

function runEngine(c: CrossCase): number[] {
  const field = { ...createDefaultBattleField() }
  field.weather = c.field.weather ?? null
  field.terrain = c.field.terrain ?? null
  field.isReflect = c.field.reflect ?? false
  field.isLightScreen = c.field.lightScreen ?? false
  field.isAuroraVeil = c.field.auroraVeil ?? false
  field.isGravity = c.field.gravity ?? false
  const attacker = toBattleState(c.attacker)
  attacker.chargeActive = c.charge
  attacker.metronomeMultiplier = c.metronome
  const result = executeDamageCalculation({
    attacker,
    defender: toBattleState(c.defender),
    move: findMove(c.move),
    field,
    isCritical: c.crit,
  })
  return Array.from(result.rolls)
}

function runSmogon(c: CrossCase): number[] {
  const repoMove = findMove(c.move)
  const attacker = toSmogonPokemon(c.attacker)
  const defender = toSmogonPokemon(c.defender)

  // 両者の実数値（ランク補正前）が一致すること
  for (const [label, side, sm] of [['攻撃側', c.attacker, attacker], ['防御側', c.defender, defender]] as const) {
    const engineStats = calculateStats({ baseStats: side.base, sp: spOf(side), statNatures: statNaturesOf(side.nature) })
    expect({ ...sm.rawStats }, `${c.label}: ${label}の実数値`).toEqual({ ...engineStats })
  }

  const move = new Move(GEN, repoMove.nameEn, {
    isCrit: c.crit,
    overrides: { basePower: repoMove.power ?? 0 },
    timesUsedWithMetronome: c.metronome !== undefined ? Math.round((c.metronome - 1) * 5) : undefined,
  })
  assertSameMoveData(c.label, repoMove, move)

  const field = new Field({
    weather: c.field.weather ? WEATHER_EN[c.field.weather] : undefined,
    terrain: c.field.terrain ? TERRAIN_EN[c.field.terrain] : undefined,
    isGravity: c.field.gravity ?? false,
    attackerSide: { isCharge: c.charge },
    defenderSide: {
      isReflect: c.field.reflect ?? false,
      isLightScreen: c.field.lightScreen ?? false,
      isAuroraVeil: c.field.auroraVeil ?? false,
    },
  })
  const result = calculate(GEN, attacker, defender, move, field)
  const dmg = result.damage
  if (typeof dmg === 'number') return Array.from({ length: 16 }, () => dmg)
  if (!Array.isArray(dmg) || dmg.length !== 16 || typeof dmg[0] !== 'number') {
    throw new Error(`${c.label}: 単発 16 ロール以外の結果`)
  }
  return dmg as number[]
}

// ─────────────────────────────────────────────────────────────
// ケース表
// ─────────────────────────────────────────────────────────────
const FIRE_GRASS: TypeName[] = ['くさ']
const ONLY_A: VariantId[] = ['A']

/** 威力段階（onBasePower）の補正 */
const BASE_POWER_FEATURES: Feature[] = [
  { label: 'テクニシャン（40）', move: 'マッハパンチ', attacker: { ability: 'テクニシャン', types: ['かくとう'] } },
  { label: 'テクニシャン（60・特殊）', move: 'スピードスター', attacker: { ability: 'テクニシャン' } },
  { label: 'テクニシャン（80 は対象外）', move: 'アイアンヘッド', attacker: { ability: 'テクニシャン' } },
  { label: 'テクニシャン＋タイプ強化（くろおび）', move: 'マッハパンチ', attacker: { ability: 'テクニシャン', item: 'くろおび' } },
  { label: 'テクニシャン＋とけないこおり', move: 'こおりのつぶて', attacker: { ability: 'テクニシャン', item: 'とけないこおり', types: ['こおり'] } },
  { label: 'テクニシャン＋けたぐり（解決後威力 60）', move: 'けたぐり', attacker: { ability: 'テクニシャン' }, defender: { weight: 30 } },
  { label: 'テクニシャン＋けたぐり（解決後威力 100 は対象外）', move: 'けたぐり', attacker: { ability: 'テクニシャン' }, defender: { weight: 150 } },
  { label: 'かたいツメ（接触）', move: 'アイアンヘッド', attacker: { ability: 'かたいツメ' } },
  { label: 'かたいツメ（非接触は対象外）', move: 'じしん', attacker: { ability: 'かたいツメ' } },
  { label: 'かたいツメ＋いのちのたま', move: 'アイアンヘッド', attacker: { ability: 'かたいツメ', item: 'いのちのたま', types: ['はがね'] } },
  { label: 'ちからずく', move: 'かみなりパンチ', attacker: { ability: 'ちからずく' } },
  { label: 'ちからずく＋いのちのたま', move: 'かえんほうしゃ', attacker: { ability: 'ちからずく', item: 'いのちのたま', types: ['ほのお'] } },
  { label: 'ちからずく（追加効果なし）', move: 'じしん', attacker: { ability: 'ちからずく' } },
  { label: 'すてみ', move: 'ブレイブバード', attacker: { ability: 'すてみ', types: ['ひこう'] } },
  { label: 'すてみ＋シルクのスカーフ', move: 'すてみタックル', attacker: { ability: 'すてみ', item: 'シルクのスカーフ' } },
  { label: 'てつのこぶし', move: 'かみなりパンチ', attacker: { ability: 'てつのこぶし' } },
  { label: 'てつのこぶし＋パンチグローブ', move: 'マッハパンチ', attacker: { ability: 'てつのこぶし', item: 'パンチグローブ', types: ['かくとう'] } },
  { label: 'メガランチャー', move: 'あくのはどう', attacker: { ability: 'メガランチャー' } },
  { label: 'メガランチャー＋りゅうのキバ', move: 'りゅうのはどう', attacker: { ability: 'メガランチャー', item: 'りゅうのキバ', types: ['ドラゴン'] } },
  { label: 'きれあじ', move: 'シザークロス', attacker: { ability: 'きれあじ' } },
  { label: 'きれあじ＋STAB', move: 'リーフブレード', attacker: { ability: 'きれあじ', types: ['くさ'] } },
  { label: 'がんじょうあご', move: 'かみくだく', attacker: { ability: 'がんじょうあご' } },
  { label: 'がんじょうあご＋もくたん', move: 'ほのおのキバ', attacker: { ability: 'がんじょうあご', item: 'もくたん' } },
  { label: 'パンクロック（攻撃側）', move: 'ばくおんぱ', attacker: { ability: 'パンクロック' } },
  { label: 'はがねのせいしん', move: 'アイアンヘッド', attacker: { ability: 'はがねのせいしん' } },
  { label: 'はがねのせいしん＋メタルコート', move: 'ラスターカノン', attacker: { ability: 'はがねのせいしん', item: 'メタルコート', types: ['はがね'] } },
  { label: 'すなのちから（すなあらし）', move: 'ストーンエッジ', attacker: { ability: 'すなのちから' }, field: { weather: 'すなあらし' } },
  { label: 'すなのちから＋かたいいし', move: 'ストーンエッジ', attacker: { ability: 'すなのちから', item: 'かたいいし', types: ['いわ'] }, field: { weather: 'すなあらし' } },
  { label: 'すなのちから（天候なし）', move: 'じしん', attacker: { ability: 'すなのちから' } },
  { label: 'フェアリースキン', move: 'ハイパーボイス', attacker: { ability: 'フェアリースキン', types: ['フェアリー'] } },
  { label: 'フェアリースキン＋こだわりメガネ', move: 'ハイパーボイス', attacker: { ability: 'フェアリースキン', item: 'こだわりメガネ', types: ['フェアリー'] } },
  { label: 'スカイスキン', move: 'すてみタックル', attacker: { ability: 'スカイスキン', types: ['ひこう'] } },
  { label: 'スカイスキン＋いのちのたま', move: 'すてみタックル', attacker: { ability: 'スカイスキン', item: 'いのちのたま', types: ['ひこう'] } },
  { label: 'エレキスキン（エレキフィールド）', move: 'でんこうせっか', attacker: { ability: 'エレキスキン', types: ['でんき'] }, field: { terrain: 'エレキ' } },
  { label: 'フリーズスキン', move: 'ハイパーボイス', attacker: { ability: 'フリーズスキン' }, defender: { types: ['ドラゴン'] } },
  { label: 'ドラゴンスキン', move: 'すてみタックル', attacker: { ability: 'ドラゴンスキン', types: ['ドラゴン'] } },
  { label: 'スキン＋シルクのスカーフ（変換後は対象外）', move: 'ハイパーボイス', attacker: { ability: 'フェアリースキン', item: 'シルクのスカーフ' } },
  { label: 'フェアリーオーラ（攻撃側）', move: 'ムーンフォース', attacker: { ability: 'フェアリーオーラ', types: ['フェアリー'] } },
  { label: 'フェアリーオーラ（防御側）', move: 'ムーンフォース', defender: { ability: 'フェアリーオーラ' } },
  { label: 'フェアリーオーラ＋ようせいのハネ', move: 'ムーンフォース', attacker: { ability: 'フェアリーオーラ', item: 'ようせいのハネ', types: ['フェアリー'] } },
  { label: 'ちからのハチマキ', move: 'インファイト', attacker: { item: 'ちからのハチマキ', types: ['かくとう'] } },
  { label: 'ものしりメガネ', move: 'だいもんじ', attacker: { item: 'ものしりメガネ', types: ['ほのお'] } },
  { label: 'もくたん', move: 'フレアドライブ', attacker: { item: 'もくたん', types: ['ほのお'] } },
  { label: 'しんぴのしずく', move: 'なみのり', attacker: { item: 'しんぴのしずく' } },
  { label: 'じしゃく', move: '１０まんボルト', attacker: { item: 'じしゃく', types: ['でんき'] } },
  { label: 'くろいメガネ', move: 'あくのはどう', attacker: { item: 'くろいメガネ', types: ['あく'] } },
  { label: 'ほのおのジュエル', move: 'かえんほうしゃ', attacker: { item: 'ほのおのジュエル' } },
  { label: 'ノーマルジュエル', move: 'でんこうせっか', attacker: { item: 'ノーマルジュエル' } },
  { label: 'そうだいしょう（1体）', move: 'かみくだく', attacker: { ability: 'そうだいしょう', fallen: 1, types: ['あく'] } },
  { label: 'そうだいしょう（2体）＋いのちのたま', move: 'かみくだく', attacker: { ability: 'そうだいしょう', fallen: 2, item: 'いのちのたま' } },
  { label: 'じゅうでん', move: '１０まんボルト', charge: true, attacker: { types: ['でんき'] } },
  { label: 'じゅうでん＋じしゃく', move: '１０まんボルト', charge: true, attacker: { item: 'じしゃく' } },
  { label: 'Gのちから（じゅうりょく）', move: 'Gのちから', field: { gravity: true }, attacker: { types: ['くさ'] } },
  { label: 'ねつぼうそう（やけど）', move: 'かえんほうしゃ', attacker: { ability: 'ねつぼうそう', status: 'やけど' } },
  { label: 'かんそうはだ（ほのお被弾）', move: 'かえんほうしゃ', defender: { ability: 'かんそうはだ' } },
  { label: 'かんそうはだ＋もくたん', move: 'フレアドライブ', attacker: { item: 'もくたん' }, defender: { ability: 'かんそうはだ' } },
  { label: 'からげんき（どく）', move: 'からげんき', attacker: { status: 'どく' } },
  { label: 'からげんき（やけど・やけど半減なし）＋シルクのスカーフ', move: 'からげんき', attacker: { status: 'やけど', item: 'シルクのスカーフ' } },
  { label: 'ウェザーボール（はれ）', move: 'ウェザーボール', field: { weather: 'はれ' } },
  { label: 'ウェザーボール（すなあらし）＋テクニシャン（解決後威力 100 は対象外）', move: 'ウェザーボール', attacker: { ability: 'テクニシャン' }, field: { weather: 'すなあらし' } },
  { label: 'ウェザーボール（天候なし）＋テクニシャン', move: 'ウェザーボール', attacker: { ability: 'テクニシャン' } },
  { label: 'だいちのはどう（エレキフィールド）', move: 'だいちのはどう', field: { terrain: 'エレキ' } },
  { label: 'だいちのはどう（ミストフィールド）＋フェアリースキン', move: 'だいちのはどう', attacker: { ability: 'フェアリースキン' }, field: { terrain: 'ミスト' } },
]

/** フィールド（威力段階） */
const TERRAIN_FEATURES: Feature[] = [
  { label: 'エレキフィールド', move: '１０まんボルト', field: { terrain: 'エレキ' } },
  { label: 'エレキフィールド＋STAB＋いのちのたま', move: '１０まんボルト', attacker: { types: ['でんき'], item: 'いのちのたま' }, field: { terrain: 'エレキ' } },
  { label: 'エレキフィールド（ひこうの使用者は非接地）', move: '１０まんボルト', attacker: { types: ['ひこう'] }, field: { terrain: 'エレキ' } },
  { label: 'エレキフィールド（じゅうりょくで接地）', move: '１０まんボルト', attacker: { types: ['ひこう'] }, field: { terrain: 'エレキ', gravity: true } },
  { label: 'グラスフィールド', move: 'エナジーボール', attacker: { types: ['くさ'] }, field: { terrain: 'グラス' } },
  { label: 'グラスフィールド（じしん半減）', move: 'じしん', field: { terrain: 'グラス' } },
  { label: 'グラスフィールド（じならし半減）', move: 'じならし', field: { terrain: 'グラス' } },
  { label: 'グラスフィールド（ふうせんの受け手は対象外・かたやぶりのじしんで確認）', move: 'じしん', defender: { item: 'ふうせん' }, attacker: { ability: 'かたやぶり' }, field: { terrain: 'グラス' } },
  { label: 'グラスフィールド（かたやぶりで ふゆう を無視＝接地扱いで半減）', move: 'じしん', defender: { ability: 'ふゆう' }, attacker: { ability: 'かたやぶり' }, field: { terrain: 'グラス' } },
  { label: 'ミストフィールド（ふゆうの受け手は対象外）', move: 'りゅうせいぐん', defender: { ability: 'ふゆう' }, field: { terrain: 'ミスト' } },
  { label: 'サイコフィールド', move: 'サイコキネシス', field: { terrain: 'サイコ' } },
  { label: 'ミストフィールド（ドラゴン半減）', move: 'りゅうせいぐん', attacker: { types: ['ドラゴン'] }, field: { terrain: 'ミスト' } },
  { label: 'ミストフィールド（ひこうの受け手は対象外）', move: 'りゅうせいぐん', defender: { types: ['ひこう'] }, field: { terrain: 'ミスト' } },
  { label: 'ミストフィールド＋りゅうのキバ', move: 'げきりん', attacker: { item: 'りゅうのキバ' }, field: { terrain: 'ミスト' } },
]

/** 攻撃段階（onModifyAtk / onModifySpA） */
const ATTACK_FEATURES: Feature[] = [
  { label: 'こだわりハチマキ', move: 'インファイト', attacker: { item: 'こだわりハチマキ', types: ['かくとう'] } },
  { label: 'こだわりメガネ', move: 'りゅうせいぐん', attacker: { item: 'こだわりメガネ', types: ['ドラゴン'] } },
  { label: 'ちからもち', move: 'アクアテール', attacker: { ability: 'ちからもち', types: ['みず'] } },
  { label: 'ヨガパワー＋こだわりハチマキ', move: 'インファイト', attacker: { ability: 'ヨガパワー', item: 'こだわりハチマキ' } },
  { label: 'こんじょう（どく）', move: 'インファイト', attacker: { ability: 'こんじょう', status: 'どく' } },
  { label: 'こんじょう（やけど・やけど半減なし）＋からげんき', move: 'からげんき', attacker: { ability: 'こんじょう', status: 'やけど' } },
  { label: 'はりきり', move: 'インファイト', attacker: { ability: 'はりきり' } },
  { label: 'はりきり＋こだわりハチマキ', move: 'アイアンヘッド', attacker: { ability: 'はりきり', item: 'こだわりハチマキ' } },
  { label: 'サンパワー（はれ）', move: 'かえんほうしゃ', attacker: { ability: 'サンパワー', types: ['ほのお'] }, field: { weather: 'はれ' } },
  { label: 'もうか（発動）', move: 'かえんほうしゃ', attacker: { ability: 'もうか', activated: true, types: ['ほのお'] } },
  { label: 'げきりゅう（発動）', move: 'アクアテール', attacker: { ability: 'げきりゅう', activated: true } },
  { label: 'しんりょく（発動）', move: 'エナジーボール', attacker: { ability: 'しんりょく', activated: true } },
  { label: 'むしのしらせ（発動）', move: 'シザークロス', attacker: { ability: 'むしのしらせ', activated: true } },
  { label: 'もうか（発動）＋ウェザーボール（はれ＝ほのお）', move: 'ウェザーボール', attacker: { ability: 'もうか', activated: true }, field: { weather: 'はれ' } },
  { label: 'はりこみ（発動）', move: 'かみくだく', attacker: { ability: 'はりこみ', activated: true } },
  { label: 'もらいび（発動）', move: 'フレアドライブ', attacker: { ability: 'もらいび', activated: true } },
  { label: 'ほのおのたてがみ', move: 'フレアドライブ', attacker: { ability: 'ほのおのたてがみ' } },
  { label: 'トランジスタ', move: '１０まんボルト', attacker: { ability: 'トランジスタ' } },
  { label: 'りゅうのあぎと', move: 'りゅうせいぐん', attacker: { ability: 'りゅうのあぎと' } },
  { label: 'いわはこび', move: 'ストーンエッジ', attacker: { ability: 'いわはこび', types: ['いわ'] } },
  { label: 'すいほう（攻撃側）', move: 'ハイドロポンプ', attacker: { ability: 'すいほう', types: ['みず'] } },
  { label: 'すいほう（防御側）', move: 'かえんほうしゃ', defender: { ability: 'すいほう' } },
  { label: 'あついしぼう（こおり）', move: 'れいとうビーム', defender: { ability: 'あついしぼう' } },
  { label: 'あついしぼう（ほのお）＋こだわりメガネ', move: 'だいもんじ', attacker: { item: 'こだわりメガネ' }, defender: { ability: 'あついしぼう' } },
  { label: 'あついしぼう（かたやぶりで貫通）', move: 'れいとうビーム', attacker: { ability: 'かたやぶり' }, defender: { ability: 'あついしぼう' } },
  { label: 'たいねつ', move: 'だいもんじ', attacker: { types: ['ほのお'] }, defender: { ability: 'たいねつ' } },
  { label: 'わざわいのおふだ（物理）', move: 'インファイト', defender: { ability: 'わざわいのおふだ' } },
  { label: 'わざわいのうつわ（特殊）', move: 'だいもんじ', defender: { ability: 'わざわいのうつわ' } },
  { label: 'わざわいのおふだ＋こだわりハチマキ', move: 'インファイト', attacker: { item: 'こだわりハチマキ' }, defender: { ability: 'わざわいのおふだ' } },
  { label: 'こだいかっせい（ブーストエナジー・A 最大）', move: 'インファイト', attacker: { ability: 'こだいかっせい', item: 'ブーストエナジー' }, variants: ONLY_A },
  { label: 'こだいかっせい（はれ・A 最大）', move: 'フレアドライブ', attacker: { ability: 'こだいかっせい' }, field: { weather: 'はれ' }, variants: ONLY_A },
  { label: 'クォークチャージ（エレキフィールド・C 最大）', move: '１０まんボルト', attacker: { ability: 'クォークチャージ' }, field: { terrain: 'エレキ' }, variants: ONLY_A },
  { label: 'クォークチャージ（C 最大でない物理技は対象外）', move: 'インファイト', attacker: { ability: 'クォークチャージ', item: 'ブーストエナジー', base: B(80, 90, 80, 130, 80, 100) }, variants: ONLY_A },
  { label: 'でんきだま（ピカチュウ）', move: '１０まんボルト', attacker: { species: 'Pikachu', speciesJa: 'ピカチュウ', item: 'でんきだま', types: ['でんき'] } },
]

/** 防御段階（onModifyDef / onModifySpD）と天候の防御補正 */
const DEFENSE_FEATURES: Feature[] = [
  { label: 'とつげきチョッキ', move: 'なみのり', defender: { item: 'とつげきチョッキ' } },
  { label: 'とつげきチョッキ（物理は対象外）', move: 'インファイト', defender: { item: 'とつげきチョッキ' } },
  { label: 'しんかのきせき（物理）', move: 'インファイト', defender: { species: 'Chansey', item: 'しんかのきせき' } },
  { label: 'しんかのきせき（特殊）', move: 'サイコキネシス', defender: { species: 'Chansey', item: 'しんかのきせき' } },
  { label: 'ふしぎなうろこ（まひ）', move: 'インファイト', defender: { ability: 'ふしぎなうろこ', status: 'まひ' } },
  { label: 'ファーコート', move: 'インファイト', defender: { ability: 'ファーコート' } },
  { label: 'ファーコート（かたやぶりで貫通）', move: 'インファイト', attacker: { ability: 'かたやぶり' }, defender: { ability: 'ファーコート' } },
  { label: 'くさのけがわ（グラスフィールド）', move: 'インファイト', defender: { ability: 'くさのけがわ' }, field: { terrain: 'グラス' } },
  { label: 'すなあらし（いわの特防）', move: 'なみのり', defender: { types: ['いわ'] }, field: { weather: 'すなあらし' } },
  { label: 'すなあらし（いわの特防）＋とつげきチョッキ', move: 'なみのり', defender: { types: ['いわ'], item: 'とつげきチョッキ' }, field: { weather: 'すなあらし' } },
  { label: 'ゆき（こおりの防御）', move: 'インファイト', defender: { types: ['こおり'] }, field: { weather: 'ゆき' } },
  { label: 'わざわいのつるぎ（物理）', move: 'インファイト', attacker: { ability: 'わざわいのつるぎ' } },
  { label: 'わざわいのたま（特殊）', move: 'サイコキネシス', attacker: { ability: 'わざわいのたま' } },
]

/** 最終補正（onModifyDamage）・乱数前補正・タイプ相性 */
const FINAL_FEATURES: Feature[] = [
  { label: 'いのちのたま（物理）', move: 'インファイト', attacker: { item: 'いのちのたま' } },
  { label: 'いのちのたま（特殊・STAB）', move: 'かえんほうしゃ', attacker: { item: 'いのちのたま', types: ['ほのお'] } },
  { label: 'たつじんのおび（抜群）', move: 'かえんほうしゃ', attacker: { item: 'たつじんのおび' }, defender: { types: FIRE_GRASS } },
  { label: 'たつじんのおび（等倍は対象外）', move: 'かえんほうしゃ', attacker: { item: 'たつじんのおび' } },
  { label: 'いろめがね', move: 'かえんほうしゃ', attacker: { ability: 'いろめがね' }, defender: { types: ['みず'] } },
  { label: 'いろめがね＋いのちのたま', move: 'シザークロス', attacker: { ability: 'いろめがね', item: 'いのちのたま' }, defender: { types: ['ほのお'] } },
  { label: 'リフレクター', move: 'インファイト', field: { reflect: true } },
  { label: 'ひかりのかべ', move: 'サイコキネシス', field: { lightScreen: true } },
  { label: 'オーロラベール', move: 'サイコキネシス', field: { auroraVeil: true } },
  { label: 'リフレクター＋いのちのたま', move: 'アイアンヘッド', attacker: { item: 'いのちのたま' }, field: { reflect: true } },
  { label: 'リフレクター（急所で無視）', move: 'インファイト', crit: true, field: { reflect: true } },
  { label: 'リフレクター（すりぬけで無視）', move: 'インファイト', attacker: { ability: 'すりぬけ' }, field: { reflect: true } },
  { label: 'マルチスケイル', move: 'れいとうビーム', defender: { ability: 'マルチスケイル', activated: true } },
  { label: 'マルチスケイル（かたやぶりで貫通）', move: 'インファイト', attacker: { ability: 'かたやぶり' }, defender: { ability: 'マルチスケイル', activated: true } },
  { label: 'ファントムガード（かたやぶりでも有効）', move: 'インファイト', attacker: { ability: 'かたやぶり' }, defender: { ability: 'ファントムガード', activated: true } },
  { label: 'マルチスケイル＋ひかりのかべ＋いのちのたま', move: 'れいとうビーム', attacker: { item: 'いのちのたま' }, defender: { ability: 'マルチスケイル', activated: true }, field: { lightScreen: true } },
  { label: 'フィルター（抜群）', move: 'かえんほうしゃ', defender: { ability: 'フィルター', types: FIRE_GRASS } },
  { label: 'ハードロック＋たつじんのおび', move: 'ストーンエッジ', attacker: { item: 'たつじんのおび' }, defender: { ability: 'ハードロック', types: ['ひこう'] } },
  { label: 'フィルター（かたやぶりで貫通）', move: 'かえんほうしゃ', attacker: { ability: 'かたやぶり' }, defender: { ability: 'フィルター', types: FIRE_GRASS } },
  { label: 'もふもふ（接触半減）', move: 'インファイト', defender: { ability: 'もふもふ' } },
  { label: 'もふもふ（ほのお 2 倍・非接触）', move: 'かえんほうしゃ', defender: { ability: 'もふもふ' } },
  { label: 'もふもふ（接触ほのお: 半減×2 倍）', move: 'フレアドライブ', defender: { ability: 'もふもふ' } },
  { label: 'もふもふ（かたやぶりで貫通）', move: 'インファイト', attacker: { ability: 'かたやぶり' }, defender: { ability: 'もふもふ' } },
  { label: 'はどうのぼうご（接触半減）', move: 'アイアンヘッド', defender: { ability: 'はどうのぼうご' } },
  { label: 'パンクロック（防御側）', move: 'ハイパーボイス', defender: { ability: 'パンクロック' } },
  { label: 'こおりのりんぷん', move: 'サイコキネシス', defender: { ability: 'こおりのりんぷん' } },
  { label: 'オッカのみ（抜群）', move: 'かえんほうしゃ', defender: { item: 'オッカのみ', types: FIRE_GRASS } },
  { label: 'オッカのみ＋いのちのたま＋リフレクター外の特殊', move: 'かえんほうしゃ', attacker: { item: 'いのちのたま' }, defender: { item: 'オッカのみ', types: FIRE_GRASS } },
  { label: 'ヤチェのみ（4倍）', move: 'れいとうビーム', defender: { item: 'ヤチェのみ', types: ['ドラゴン', 'ひこう'] } },
  { label: 'ホズのみ（等倍ノーマル）', move: 'すてみタックル', defender: { item: 'ホズのみ' } },
  { label: 'メトロノーム ×1.2', move: 'インファイト', attacker: { item: 'メトロノーム' }, metronome: 1.2 },
  { label: 'メトロノーム ×2.0', move: 'インファイト', attacker: { item: 'メトロノーム' }, metronome: 2 },
]

/** 乱数前の補正（天候・急所）・タイプ一致・相性・やけど・特殊な技 */
const MISC_FEATURES: Feature[] = [
  { label: 'はれ（ほのお）', move: 'かえんほうしゃ', field: { weather: 'はれ' } },
  { label: 'はれ（みず半減）', move: 'なみのり', field: { weather: 'はれ' } },
  { label: 'あめ（みず）＋STAB', move: 'なみのり', attacker: { types: ['みず'] }, field: { weather: 'あめ' } },
  { label: 'あめ（ほのお半減）', move: 'かえんほうしゃ', field: { weather: 'あめ' } },
  { label: 'メガソーラー（天候なしでも晴れ扱い）', move: 'かえんほうしゃ', attacker: { ability: 'メガソーラー' } },
  { label: '急所', move: 'インファイト', crit: true },
  { label: '急所（攻撃側の下降ランク・防御側の上昇ランクを無視）', move: 'インファイト', crit: true, attacker: { ranks: { atk: -2 } }, defender: { ranks: { def: 2 } } },
  { label: '急所＋いのちのたま＋たつじんのおび以外', move: 'かえんほうしゃ', crit: true, attacker: { item: 'いのちのたま' }, defender: { types: FIRE_GRASS } },
  { label: 'やけど（物理半減）', move: 'インファイト', attacker: { status: 'やけど' } },
  { label: 'やけど（特殊は対象外）', move: 'かえんほうしゃ', attacker: { status: 'やけど' } },
  { label: 'やけど＋いのちのたま＋リフレクター', move: 'アイアンヘッド', attacker: { status: 'やけど', item: 'いのちのたま' }, field: { reflect: true } },
  { label: 'タイプ一致', move: 'かみくだく', attacker: { types: ['あく'] } },
  { label: 'てきおうりょく', move: 'かみくだく', attacker: { ability: 'てきおうりょく', types: ['あく'] } },
  { label: 'てきおうりょく＋いのちのたま', move: 'りゅうせいぐん', attacker: { ability: 'てきおうりょく', item: 'いのちのたま', types: ['ドラゴン'] } },
  { label: '4倍（いわ → ほのお/ひこう）', move: 'ストーンエッジ', defender: { types: ['ほのお', 'ひこう'] } },
  { label: '1/4倍（くさ → ほのお/ドラゴン）', move: 'エナジーボール', defender: { types: ['ほのお', 'ドラゴン'] } },
  { label: '1/4倍＋いろめがね', move: 'エナジーボール', attacker: { ability: 'いろめがね' }, defender: { types: ['ほのお', 'ドラゴン'] } },
  { label: '無効（ノーマル → ゴースト）', move: 'すてみタックル', defender: { types: ['ゴースト'] } },
  { label: 'きもったま（ノーマル → ゴースト）', move: 'すてみタックル', attacker: { ability: 'きもったま' }, defender: { types: ['ゴースト'] } },
  { label: 'フリーズドライ（みず）', move: 'フリーズドライ', defender: { types: ['みず', 'じめん'] } },
  { label: 'フライングプレス', move: 'フライングプレス', defender: { types: ['くさ'] } },
  { label: 'ボディプレス', move: 'ボディプレス', attacker: { ranks: { def: 1 } } },
  { label: 'イカサマ', move: 'イカサマ' },
  { label: 'サイコショック', move: 'サイコショック' },
  { label: 'アシストパワー', move: 'アシストパワー', attacker: { ranks: { spa: 2, def: 1 } } },
  { label: 'エレキボール（スカーフ対まひ）', move: 'エレキボール', attacker: { item: 'こだわりスカーフ' }, defender: { status: 'まひ' } },
  { label: 'エレキボール（雨のすいすい）', move: 'エレキボール', attacker: { ability: 'すいすい' }, field: { weather: 'あめ' } },
  { label: 'ジャイロボール（鉄球対スカーフ）', move: 'ジャイロボール', attacker: { item: 'くろいてっきゅう' }, defender: { item: 'こだわりスカーフ' } },
  { label: 'ジャイロボール（まひ対はやあし）', move: 'ジャイロボール', attacker: { status: 'まひ' }, defender: { status: 'まひ', ability: 'はやあし' } },
  { label: 'ヒートスタンプ（自分がヘヴィメタル）', move: 'ヒートスタンプ', attacker: { weight: 125, ability: 'ヘヴィメタル' }, defender: { weight: 50 } },
  { label: 'ヒートスタンプ（相手がライトメタル）', move: 'ヒートスタンプ', attacker: { weight: 100 }, defender: { weight: 50.1, ability: 'ライトメタル' } },
  { label: 'ヘビーボンバー（相手がヘヴィメタル）', move: 'ヘビーボンバー', attacker: { weight: 150 }, defender: { weight: 50, ability: 'ヘヴィメタル' } },
  { label: 'けたぐり（相手がライトメタル）', move: 'けたぐり', defender: { weight: 150, ability: 'ライトメタル' } },
  { label: 'くさむすび（相手がヘヴィメタル）', move: 'くさむすび', defender: { weight: 100, ability: 'ヘヴィメタル' } },
  { label: 'くさむすび（かたやぶり）', move: 'くさむすび', attacker: { ability: 'かたやぶり' }, defender: { weight: 100, ability: 'ヘヴィメタル' } },
  { label: 'ヘビーボンバー（体重比 3 倍）', move: 'ヘビーボンバー', attacker: { weight: 150 }, defender: { weight: 50 } },
  { label: 'けたぐり（体重 100kg 境界）', move: 'けたぐり', defender: { weight: 100 } },
]

const CASES: CrossCase[] = expandFeatures([
  ...BASE_POWER_FEATURES,
  ...TERRAIN_FEATURES,
  ...ATTACK_FEATURES,
  ...DEFENSE_FEATURES,
  ...FINAL_FEATURES,
  ...MISC_FEATURES,
])

describe('@smogon/calc（Gen 9）とのクロスチェック: 16 ロール完全一致', () => {
  it('ケース数（威力・攻撃・防御・最終の各段階を網羅）', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(300)
  })

  it.each(CASES.map(c => [c.label, c] as const))('%s', (_label, c) => {
    expect(runEngine(c), c.label).toEqual(runSmogon(c))
  })
})

/*
 * 比較対象外（ケース表に入れていないもの）
 * - どくぼうそう: Champions 仕様で ×2（Showdown champions mod の toxicboost）。@smogon/calc Gen 9 は本編の ×1.5。
 *   tests/domain/RegMDEngine.test.ts で ×2 をピン留め
 * - かんつうドリル / ふかしのこぶし（まもる貫通 ×0.25）: Champions 固有。@smogon/calc Gen 9 に無く、
 *   @smogon/calc の Champions 実装は最終補正の前に掛けるが、Showdown champions mod（scripts.ts modifyDamage）は
 *   ModifyDamage の後に掛ける。エンジンは Showdown に合わせており RegMDEngine.test.ts でピン留め
 * - きょけんとつげき後の被ダメ ×2: @smogon/calc に状態が無い（Showdown は onSourceModifyDamage の chainModify(2)。
 *   エンジンは最終補正の後に ×2。GlaiveRush.test.ts でピン留め）
 * - こだいかっせい / クォークチャージ（防御側）: Showdown は [5325, 4096]、@smogon/calc は 5324 を使う。
 *   エンジンは Showdown の 5325
 * - スキン特性＋フィールド無しの だいちのはどう: エンジンは変換・×1.2 あり（既存仕様・TerrainPulse.test.ts）、
 *   Showdown / @smogon/calc は対象外（noModifyType）
 * - とびひざげり等の失敗時反動技 × すてみ: リポジトリの技データに recoil フラグが無い（データ差）
 * - ドラゴンクロー × きれあじ: リポジトリは slice、@smogon/calc は非 slice（データ差。ミストフィールドのケースでのみ使用）
 */
