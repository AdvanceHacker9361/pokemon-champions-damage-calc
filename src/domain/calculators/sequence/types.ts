import type { DamageRule } from '../FixedDamage'
/** ダメージ分布: 一様ロール配列、または事前計算済み (ダメージ→確率) Map */
export type DmgDist = number[] | Map<number, number>

export type SeqEvent =
  /**
   * 防御側へのダメージ（攻撃側の技）。drain/recoil 指定時は実ダメに応じて攻撃側HPを増減。
   * noTurnBoundary=true のとき、このイベントの後にターン境界処理（はんすう cud カウントダウン・
   * しゅうかく再装填）を実行しない。1ターン内の複数イベントの中間に付与し、最後のイベントのみが
   * ターンを終了させるために使う（連続技・おやこあいは `multiHit` で1イベントにまとめる）。
   * drainBoosted=true のとき、吸収回復量におおきなねっこ相当のブースト（×5324/4096）を適用する。
   */
  | {
      kind: 'attack'
      damageRule?: DamageRule
      receivedDamage?: number | null
      dmg: DmgDist
      drain?: number
      recoil?: number
      drainBoosted?: boolean
      noTurnBoundary?: boolean
      /** 防御側のみがわりを無視して本体へ当たる（音技・すりぬけ・すじがねいり） */
      bypassSubstitute?: boolean
      /** 反射元の最後の1発が本体へ与えたダメージを保存する */
      trackDamage?: boolean
    }
  /**
   * 連続技（固定多段・段階威力・変動2〜5発・おやこあい）の1使用分。
   * 各ヒットを個別にエンジンへ見せることで、ヒット間できのみ（オボン/混乱実）が発動し
   * 残りのヒットが回復後のHPに当たる（Gen5+ 仕様）。
   *
   * - `hits[k]` = (k+1) 発目のダメージ分布。
   * - `hitCountDist` 省略時は `hits.length` 発すべてが当たる。指定時（変動連続技）は
   *   `hits.length` が最大ヒット数で、`hitCountDist` が P(n発) を与える（総和 1）。
   * - drain / recoil はヒットごとに実ダメへ適用（`attack` と同式）。途中で撃破したら残りは当たらない。
   * - ターン境界はイベント全体の後に1回だけ（noTurnBoundary=true なら発生しない）。
   */
  | {
      kind: 'multiHit'
      hits: DmgDist[]
      hitCountDist?: { hits: number; prob: number }[]
      drain?: number
      recoil?: number
      drainBoosted?: boolean
      noTurnBoundary?: boolean
      /** 防御側のみがわりを無視して本体へ当たる（全ヒット共通） */
      bypassSubstitute?: boolean
      /** 反射元の最後の1発が本体へ与えたダメージを保存する */
      trackDamage?: boolean
    }
  /**
   * 攻撃側へのダメージ（防御側の反撃 = 被ダメ）。drain/recoil 指定時は実ダメに応じて防御側HPを増減。
   * bypassSubstitute=true のとき攻撃側のみがわりを無視して本体へ当たる。
   */
  | {
      kind: 'incoming'
      damageRule?: DamageRule
      receivedDamage?: number | null
      dmg: DmgDist
      /** 多段の場合は dmg の代わりに各ヒットを順に処理。反撃自体はターンを進めない。 */
      hits?: DmgDist[]
      hitCountDist?: { hits: number; prob: number }[]
      drain?: number
      recoil?: number
      drainBoosted?: boolean
      bypassSubstitute?: boolean
      /** 反射元の最後の1発が本体へ与えたダメージを保存する */
      trackDamage?: boolean
    }
  /**
   * みがわり（その側が使用）。最大HPの1/4（切り捨て）を失い、同じHPの身代わりを作る。
   * 現在HP ≤ 1/4 または既に身代わりがある場合は失敗（何も起きない）。
   * HP減少でその側のきのみ判定が走る。ターン境界としては setupTurn と同じ扱い。
   */
  | { kind: 'substitute'; side: 'attacker' | 'defender' }
  /** ダメージを伴わない補助技・積み技ターン。HPは変えず、ターン経過だけを記録する */
  | { kind: 'setupTurn'; side: 'attacker' | 'defender' }
  /** メガシンカのタイミング。HPは変えず、表示ステップだけを記録する */
  | { kind: 'megaEvolve'; side: 'attacker' | 'defender' }
  /** 痛み分け: 両者HPを floor((aHP + dHP) / 2) に均す。
   *  attackerHp 指定時は防御側のみを floor((attackerHp + dHP) / 2) に変換し
   *  攻撃側HPは変えない（総合累積=攻撃側HP固定の特殊ケース用） */
  | { kind: 'painSplit'; attackerHp?: number }
  /** 防御側への定数ダメージ（火傷・砂・毒など） */
  | { kind: 'defenderConst'; amount: number }
  /** 攻撃側への定数ダメージ */
  | { kind: 'attackerConst'; amount: number }
  /** 防御側の定数回復 */
  | { kind: 'defenderRecover'; amount: number }
  /** 攻撃側の定数回復（残飯など） */
  | { kind: 'attackerRecover'; amount: number }
  /**
   * きのみを再装填（リサイクル等）。消費済みのきのみを再び発動可能にする。
   * side 省略時は防御側（旧データとの後方互換）。
   */
  | { kind: 'rearmBerry'; side?: 'attacker' | 'defender' }
  /**
   * 宿り木のタネの1ティック（毎ターン適用）。
   * direction='fromAttacker': 攻撃側が植えた → 防御側 -amount、攻撃側 +amount
   * direction='fromDefender': 防御側が植えた → 攻撃側 -amount、防御側 +amount
   * amount は植えた側ではなく **被ダメ側の最大HP/8** をホック側で算出して渡す
   */
  | { kind: 'leechSeed'; direction: 'fromAttacker' | 'fromDefender'; amount: number }

export interface SeqStepResult {
  ruleDamage?: { min: number; max: number; failedProb: number }
  label: string
  /** このステップ完了時点の攻撃側HP周辺分布（両者生存マスのみ） */
  attackerHpDist: Map<number, number>
  /** このステップ完了時点の防御側HP周辺分布（両者生存マスのみ） */
  defenderHpDist: Map<number, number>
  /** 累積: 防御側撃破確率（両者瀕死＝反動同時死を含む表示用の値） */
  koProb: number
  /** 累積: 攻撃側瀕死確率（両者瀕死＝反動同時死を含む表示用の値） */
  faintProb: number
  /** 両者生存マスの確率 */
  bothAliveProb: number
  /**
   * このステップ中のきのみ（オボン/混乱実）の発動統計。どちらの側にもきのみが無い構成では undefined。
   * 確率は分布全体に対する質量（1ステップあたり ≤ 1）。初期状態での即発動はステップ 0 に計上。
   */
  berry?: {
    defender: SeqStepBerryStats
    attacker: SeqStepBerryStats
  }
  /**
   * このステップ後のみがわり（身代わり）統計。時系列に `substitute` イベントが1件も無い構成では undefined。
   * 確率はきのみ統計と同じく分布全体に対する質量（両者生存マスのみが寄与。1ステップあたり ≤ 1）。
   */
  substitute?: {
    defender: SeqStepSubstituteStats
    attacker: SeqStepSubstituteStats
  }
}

/** 1ステップ・片側のみがわり統計（確率はすべて分布全体に対する質量） */
export interface SeqStepSubstituteStats {
  /** ステップ後に身代わりが残っている確率（両者生存マスのうち身代わりHP>0 の質量） */
  upProb: number
  /** 身代わりが残っているマスでの身代わりHPの最小値（upProb=0 なら null） */
  minHp: number | null
  /** 身代わりが残っているマスでの身代わりHPの最大値（upProb=0 なら null） */
  maxHp: number | null
  /** このステップ（その側の substitute イベント）で身代わりを作成できた質量 */
  createdProb: number
  /** このステップ（その側の substitute イベント）で失敗した質量（HP不足・既に身代わりあり）。created+failed = ステップ前の生存質量 */
  failedProb: number
  /** failedProb のうち、既に身代わりがあったための失敗 */
  failedExistingProb: number
  /** このステップ中に身代わりが壊れた質量（連続技の途中で壊れた分を含む） */
  brokenProb: number
  /** ステップ開始時に身代わりがあり、このステップの（貫通しない）攻撃を身代わりが受けた質量 */
  hitProb: number
  /** ステップ開始時に身代わりがあり、このステップの攻撃が貫通した（本体へ当たった）質量 */
  bypassedProb: number
}

/** 1ステップ・片側のきのみ統計 */
export interface SeqStepBerryStats {
  /** このステップ中にきのみが発動した確率質量（はんすうのターン末再回復を含む） */
  triggerProb: number
  /** Σ 確率 × 実回復量（最大HPクランプ後） */
  healExpected: number
  /** このステップで再装填（しゅうかく / リサイクル）された確率質量 */
  rearmProb: number
  /** triggerProb のうち、はんすうのターン末再回復による分 */
  cudProb: number
}

/** シーケンス全体のきのみ統計（片側。きのみ未設定の側は undefined） */
export interface BerrySummarySide {
  /** 期待発動回数（各ステップの triggerProb の総和。再装填があると 1 を超えうる） */
  expectedTriggers: number
  /** 期待回復量の総和 */
  healExpected: number
}

export interface BattleSequenceResult {
  steps: SeqStepResult[]
  /** 攻撃側だけが瀕死になった時点で確定した防御側残HPの分布（累積表示用） */
  defenderHpAtAttackerFaint: Map<number, number>
  /** 防御側撃破確率（シーケンス完了時点までの累積、両者瀕死を含む） */
  defenderKoProb: number
  /** 攻撃側瀕死確率（シーケンス完了時点までの累積、両者瀕死を含む） */
  attackerFaintProb: number
  /**
   * 両者が同時に瀕死になる確率（Gen9: 反動ダメは相手を倒しても適用されるため実在するケース）。
   * defenderKoProb / attackerFaintProb の両方に含まれている。
   */
  bothFaintProb: number
  /** 攻撃側生存確率（= 1 - 攻撃側瀕死確率、両者瀕死は非生存として扱う） */
  attackerSurviveProb: number
  /** 両者生存して終了する確率 */
  bothAliveProb: number
  /** きのみの全体統計。どちらの側にもきのみが無い構成では undefined */
  berrySummary?: {
    defender?: BerrySummarySide
    attacker?: BerrySummarySide
  }
}

/** 片側のきのみ設定（オボン/混乱実 相当の1回限り条件回復） */
export interface BerryOption {
  /** 発動しきい値（この値以下へ **減少した** 時点で発動） */
  threshold: number
  /** 回復量（0 以下ならきのみなし扱い） */
  amount: number
  /** はんすう: 発動後、次のターン終了時にもう一度発動 */
  cudChew?: boolean
  /** しゅうかく/ものひろい: 各ターン終了時にこの確率で再装填（0〜1） */
  harvestChance?: number
}

export interface RunSequenceOptions {
  attackerStartHp?: number
  defenderStartHp?: number
  labels?: string[]
  /**
   * 防御側のきのみ回復（HP≤threshold へ減少した時点で1回限り自動発動・以後消費）。
   * これらの再発動は `rearmBerry` イベントでも手動再装填できる（リサイクル）。
   */
  defenderBerry?: BerryOption
  /**
   * 攻撃側のきのみ回復。防御側と同仕様で、状態は防御側と独立に保持する。
   * 発動契機は攻撃側HPが減少するイベント（被ダメ・反動・攻撃側定数・宿り木(防→攻)・痛み分け）。
   */
  attackerBerry?: BerryOption
}
