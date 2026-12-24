import type { TypeName, MoveCategory, StatKey } from '@/domain/models/Pokemon'

/**
 * 連続技の回数データ
 * - fixed: 常に count 回ヒット（ダブルキック=2、すいりゅうれんだ=3 等）
 * - variable: 2〜5回ランダム（P(2)=7/20, P(3)=7/20, P(4)=3/20, P(5)=3/20）
 */
export type MultiHitData =
  | { type: 'fixed'; count: number }
  | { type: 'variable' }
  /** 段階威力型（トリプルアクセル等）: 発ごとに威力が変わる */
  | { type: 'escalating'; powers: number[] }

export type SpecialMoveTag =
  | 'fixed' | 'half-target-hp' | 'hp-gap' | 'user-hp' | 'reflect' | 'ohko' | 'fling' | 'beat-up'
  | 'foul-play'     // イカサマ: 相手のAを使用
  | 'body-press'    // ボディプレス: 自分のBで攻撃
  | 'photon-geyser' // フォトンゲイザー: max(A,C)で判定
  | 'psyshock'      // サイコショック/サイコブレイク: 特殊技だが相手のBで計算
  | 'electro-ball'  // エレキボール: 自分/相手の実効すばやさ比
  | 'gyro-ball'     // ジャイロボール: 威力 = min(150, floor(25 * defSpe / atkSpe) + 1)
  | 'grass-knot'    // くさむすび/けたぐり: 体重依存威力
  | 'low-kick'
  | 'facade'        // からげんき: 状態異常時威力140
  | 'stealth-rock'  // ステルスロック: タイプ相性依存定数ダメージ
  | 'freeze-dry'    // フリーズドライ: みず タイプに対して2倍有効
  | 'weather-ball'  // ウェザーボール: 天候でタイプと威力が変化
  | 'stored-power'  // アシストパワー: ランク上昇分で威力増加
  | 'reversal'      // きしかいせい: HPが少ないほど威力増加
  | 'heavy-slam'    // ヘビーボンバー・ヒートスタンプ: 攻撃側/防御側の体重比で威力変化
  | 'grav-apple'    // Gのちから: じゅうりょく中は威力1.5倍
  | 'terrain-pulse' // だいちのはどう: フィールド中（接地時）はタイプがフィールド依存で威力2倍
  | 'flying-press'  // フライングプレス: かくとう技だが相性は かくとう×ひこう の積
  | 'shell-side-arm' // シェルアームズ: 物理で計算した方がダメージが大きければ物理（接触）技になる

export interface MoveFlags {
  contact: boolean
  sound: boolean
  bullet: boolean
  pulse: boolean
  punch: boolean
  bite: boolean
  slice: boolean
  recoil?: boolean
}

export interface MoveData {
  name: string
  nameEn: string
  type: TypeName
  category: MoveCategory
  power: number | null
  accuracy: number | null
  pp: 8 | 12 | 16 | 20
  priority: number
  flags: MoveFlags
  special: SpecialMoveTag | null
  /** 連続技データ（null = 単発技） */
  multiHit?: MultiHitData | null
  /** 可変威力の選択肢（おはかまいり等） */
  powerOptions?: number[]
  /** 使用後の自ステータス変化（単一ステータス: りゅうせいぐん=spa-2 等） */
  selfStatDrop?: { stat: StatKey; stages: number }
  /** 使用後の自ステータス変化（複数ステータス: アーマーキャノン=def-1&spd-1 等） */
  selfStatDrops?: { stat: StatKey; stages: number }[]
  /** 確定急所技（常に急所補正で計算） */
  alwaysCrit?: boolean
  /** 相手の防御・特防ランク補正を無視する技（せいなるつるぎ・ＤＤラリアット等） */
  ignoreDefenseStages?: boolean
  /** ちからずくの対象となる追加効果を持つ技 */
  hasSecondaryEffect?: boolean
  /**
   * 急所ランク加算値（技固有）
   * 0 = 通常 (1/24), 1 = 高急所 (1/8)
   */
  critChance?: number
  /**
   * 吸収技の回復率（与えたダメージに対する割合）。
   * 例: ドレインパンチ/ギガドレイン/きゅうけつ = 0.5、ドレインキッス = 0.75。
   * バトルシーケンスで攻撃側（吸収）の回復量計算に使用。
   */
  drain?: number
  /**
   * 反動技の自傷率（実際に与えたダメージに対する割合）。
   * 例: ブレイブバード/フレアドライブ = 1/3、もろはのずつき = 1/2。
   */
  recoil?: number
}
