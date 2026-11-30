/**
 * バトルシーケンス計算（攻撃側HP × 防御側HP の2D同時分布DP）
 *
 * 攻撃側が複数ターンにわたって技を撃つ間に、防御側からの反撃（被ダメ）や
 * 痛み分け（両者HPの平均化）を挟むシナリオを、(攻撃側HP, 防御側HP) の
 * 同時確率分布を時系列で変換することで正確にシミュレートする。
 *
 * 例: メガゲンガー vs カバルドン
 *   T1: ゲンガー鬼火（防御側に火傷）→ カバルドンの地震を耐える（被ダメ）
 *   T2: 痛み分け（両HP平均化）→ さらに地震を耐える（被ダメ）
 *   T3: 祟り目（威力130）でカバルドン撃破できるか？
 *
 * 痛み分けで両HPが結合するため、防御側だけの1D分布では表現できない。
 *
 * defenderBerry / attackerBerry オプション指定時は「オボン相当」の1回限り条件回復を再現する:
 *   その側のHPが threshold 以下へ **減少した** 時点で amount だけ回復し、以後発動しない。
 *   両側それぞれ独立のきのみ状態（消費フラグ + はんすう cud カウント）を状態キーへ packing する。
 */

import { calcDrainHeal } from '@/domain/calculators/DrainCalc'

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
      dmg: DmgDist
      drain?: number
      recoil?: number
      drainBoosted?: boolean
      noTurnBoundary?: boolean
      /** 防御側のみがわりを無視して本体へ当たる（音技・すりぬけ・すじがねいり） */
      bypassSubstitute?: boolean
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
    }
  /**
   * 攻撃側へのダメージ（防御側の反撃 = 被ダメ）。drain/recoil 指定時は実ダメに応じて防御側HPを増減。
   * bypassSubstitute=true のとき攻撃側のみがわりを無視して本体へ当たる。
   */
  | {
      kind: 'incoming'
      dmg: DmgDist
      drain?: number
      recoil?: number
      drainBoosted?: boolean
      bypassSubstitute?: boolean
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

/** 身代わりが残っているマスを統計へ加える */
function recordSubUp(stats: SeqStepSubstituteStats, hp: number, p: number): void {
  stats.upProb += p
  stats.minHp = stats.minHp === null ? hp : Math.min(stats.minHp, hp)
  stats.maxHp = stats.maxHp === null ? hp : Math.max(stats.maxHp, hp)
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

/** DmgDist を (ダメージ, 確率) のイテレータに正規化 */
function* iterDist(dmg: DmgDist): Iterable<[number, number]> {
  if (dmg instanceof Map) {
    yield* dmg
  } else {
    const n = dmg.length
    if (n === 0) return
    const p = 1 / n
    for (const r of dmg) yield [r, p]
  }
}

/**
 * `multiHit` イベントを、きのみ等の途中介入がない前提で1使用分の合計ダメージ分布へ畳み込む。
 * （ヒット数加重を含む。旧来の単一 `attack` 表現との等価性検証・表示用）
 */
export function collapseMultiHitDist(
  hits: DmgDist[],
  hitCountDist?: { hits: number; prob: number }[],
): Map<number, number> {
  const out = new Map<number, number>()
  let cur = new Map<number, number>([[0, 1]])
  const pAtLeast = (n: number) =>
    hitCountDist ? hitCountDist.reduce((s, h) => s + (h.hits >= n ? h.prob : 0), 0) : 1
  const moveOut = (m: Map<number, number>, f: number) => {
    if (f <= 0) return
    for (const [k, v] of m) out.set(k, (out.get(k) ?? 0) + v * f)
  }
  if (hitCountDist) {
    const p0 = hitCountDist.reduce((s, h) => s + (h.hits <= 0 ? h.prob : 0), 0)
    moveOut(cur, p0)
    cur = scaleMap(cur, 1 - p0)
  }
  for (let k = 0; k < hits.length; k++) {
    const next = new Map<number, number>()
    for (const [acc, q] of cur) {
      for (const [r, rp] of iterDist(hits[k])) {
        const v = acc + r
        next.set(v, (next.get(v) ?? 0) + q * rp)
      }
    }
    const n = k + 1
    const isLast = k === hits.length - 1
    const pStop = isLast ? 1 : stopRatio(hitCountDist, n, pAtLeast)
    moveOut(next, pStop)
    cur = scaleMap(next, 1 - pStop)
  }
  return out
}

function scaleMap(m: Map<number, number>, f: number): Map<number, number> {
  if (f === 1) return m
  const out = new Map<number, number>()
  if (f <= 0) return out
  for (const [k, v] of m) out.set(k, v * f)
  return out
}

/** n 発当てた時点で終了する条件付き確率 P(n) / P(≥n)（hitCountDist なしなら 0） */
function stopRatio(
  hitCountDist: { hits: number; prob: number }[] | undefined,
  n: number,
  pAtLeast: (n: number) => number,
): number {
  if (!hitCountDist) return 0
  const geq = pAtLeast(n)
  if (geq <= 0) return 0
  const exact = hitCountDist.reduce((s, h) => s + (h.hits === n ? h.prob : 0), 0)
  return Math.min(1, exact / geq)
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

/**
 * 片側のきのみ状態機械。状態は consumed(0/1) と cud(0/1/2, はんすう用カウントダウン) の packing。
 * unit = きのみなし:1 / はんすうなし:2 / はんすうあり:6
 */
interface BerryRuntime {
  active: boolean
  threshold: number
  amount: number
  cudEnabled: boolean
  harvestChance: number
  unit: number
  pack: (consumed: number, cud: number) => number
  consumedOf: (state: number) => number
  cudOf: (state: number) => number
}

function makeBerryRuntime(opt: BerryOption | undefined): BerryRuntime {
  if (opt == null || opt.amount <= 0) {
    return {
      active: false, threshold: 0, amount: 0, cudEnabled: false, harvestChance: 0, unit: 1,
      pack: () => 0, consumedOf: () => 0, cudOf: () => 0,
    }
  }
  const cudEnabled = opt.cudChew === true
  return {
    active: true,
    threshold: opt.threshold,
    amount: opt.amount,
    cudEnabled,
    harvestChance: Math.max(0, Math.min(1, opt.harvestChance ?? 0)),
    unit: cudEnabled ? 6 : 2,
    pack: (consumed, cud) => (cudEnabled ? consumed * 3 + cud : consumed),
    consumedOf: state => (cudEnabled ? Math.floor(state / 3) : state),
    cudOf: state => (cudEnabled ? state % 3 : 0),
  }
}

/** ターン境界のしゅうかく分岐（消費済みなら harvestChance で再装填） */
function harvestBranches(
  berry: BerryRuntime, consumed: number, cud: number,
): { state: number; prob: number }[] {
  if (berry.harvestChance > 0 && consumed === 1) {
    const branches = [{ state: berry.pack(0, cud), prob: berry.harvestChance }]
    if (berry.harvestChance < 1) {
      branches.push({ state: berry.pack(1, cud), prob: 1 - berry.harvestChance })
    }
    return branches
  }
  return [{ state: berry.pack(consumed, cud), prob: 1 }]
}

/**
 * バトルシーケンスを実行し、各ステップ後のHP分布と最終的な撃破/生存確率を返す。
 *
 * 状態は (攻撃側HP, 防御側HP[, 防御側きのみ状態][, 攻撃側きのみ状態]) の同時分布を
 * `Map<number, number>` で保持する。
 *   key = ((aHP * stride + dHP) * dUnit + dState) * aUnit + aState
 *   dUnit / aUnit = きのみなし:1 / はんすうなし:2 / はんすうあり:6
 * きのみを使わない構成では両 unit = 1 となり key = aHP * stride + dHP に退化する。
 * `substitute` イベントがある側は身代わりHP（0〜floor(maxHP/4)）も key の末尾へ packing する
 * （詳細は関数内の enc。みがわりイベントが無い構成では従来の key と完全に同一）。
 * 両者HP > 0 のマスのみ live として保持し、
 * 防御側が0以下 → koProb（吸収）、攻撃側が0以下 → faintProb（吸収）。
 */
export function runBattleSequence(
  events: SeqEvent[],
  attackerMaxHp: number,
  defenderMaxHp: number,
  opts: RunSequenceOptions = {},
): BattleSequenceResult {
  const stride = defenderMaxHp + 1
  const dBerry = makeBerryRuntime(opts.defenderBerry)
  const aBerry = makeBerryRuntime(opts.attackerBerry)
  const dUnit = dBerry.unit
  const aUnit = aBerry.unit

  // みがわり: その側の substitute イベントがあるときだけ身代わりHP（0〜floor(maxHP/4)）を状態に持つ
  const hasSubstitute = events.some(ev => ev.kind === 'substitute')
  const dSubCost = Math.floor(defenderMaxHp / 4)
  const aSubCost = Math.floor(attackerMaxHp / 4)
  const dSubUnit = events.some(ev => ev.kind === 'substitute' && ev.side === 'defender') ? dSubCost + 1 : 1
  const aSubUnit = events.some(ev => ev.kind === 'substitute' && ev.side === 'attacker') ? aSubCost + 1 : 1

  /**
   * key = ((((aHP * stride + dHP) * dUnit + dState) * aUnit + aState) * dSubUnit + dSub) * aSubUnit + aSub
   * みがわりイベントが無い側の SubUnit は 1 なので、みがわりなしの構成では従来の key に完全に退化する。
   */
  const enc = (a: number, d: number, dState = 0, aState = 0, dSub = 0, aSub = 0): number =>
    ((((a * stride + d) * dUnit + dState) * aUnit + aState) * dSubUnit + dSub) * aSubUnit + aSub

  const dec = (key: number): {
    a: number; d: number; dState: number; aState: number; dSub: number; aSub: number
  } => {
    let rest = key
    const aSub = aSubUnit === 1 ? 0 : rest % aSubUnit
    if (aSubUnit !== 1) rest = Math.floor(rest / aSubUnit)
    const dSub = dSubUnit === 1 ? 0 : rest % dSubUnit
    if (dSubUnit !== 1) rest = Math.floor(rest / dSubUnit)
    const aState = aUnit === 1 ? 0 : rest % aUnit
    if (aUnit !== 1) rest = Math.floor(rest / aUnit)
    const dState = dUnit === 1 ? 0 : rest % dUnit
    const baseAD = dUnit === 1 ? rest : Math.floor(rest / dUnit)
    return { a: Math.floor(baseAD / stride), d: baseAD % stride, dState, aState, dSub, aSub }
  }

  // ステップごとのみがわり統計（記録後にリセット）
  const newSubStats = (): SeqStepSubstituteStats => ({
    upProb: 0, minHp: null, maxHp: null,
    createdProb: 0, failedProb: 0, failedExistingProb: 0, brokenProb: 0, hitProb: 0, bypassedProb: 0,
  })
  let subD = newSubStats()
  let subA = newSubStats()

  // ステップごとのきのみ統計（記録後にリセット）。初期発動はステップ 0 に計上される
  const newBerryStats = (): SeqStepBerryStats => ({ triggerProb: 0, healExpected: 0, rearmProb: 0, cudProb: 0 })
  let stepD = newBerryStats()
  let stepA = newBerryStats()
  const totalD: BerrySummarySide = { expectedTriggers: 0, healExpected: 0 }
  const totalA: BerrySummarySide = { expectedTriggers: 0, healExpected: 0 }

  /**
   * 防御側HP減少後のきのみ発動チェック（HP≤threshold && 未消費 → +amount＋消費＋はんすう予約）。
   * mass = この状態遷移の確率質量（発動統計に計上）
   */
  function triggerD(d: number, state: number, mass: number): { d: number; state: number } {
    if (dBerry.active && dBerry.consumedOf(state) === 0 && d > 0 && d <= dBerry.threshold) {
      const healed = Math.min(defenderMaxHp, d + dBerry.amount)
      stepD.triggerProb += mass
      stepD.healExpected += mass * (healed - d)
      return { d: healed, state: dBerry.pack(1, dBerry.cudEnabled ? 2 : 0) }
    }
    return { d, state }
  }

  /** 攻撃側HP減少後のきのみ発動チェック（防御側と同仕様） */
  function triggerA(a: number, state: number, mass: number): { a: number; state: number } {
    if (aBerry.active && aBerry.consumedOf(state) === 0 && a > 0 && a <= aBerry.threshold) {
      const healed = Math.min(attackerMaxHp, a + aBerry.amount)
      stepA.triggerProb += mass
      stepA.healExpected += mass * (healed - a)
      return { a: healed, state: aBerry.pack(1, aBerry.cudEnabled ? 2 : 0) }
    }
    return { a, state }
  }

  /** 攻撃側HPが減少したときだけきのみ判定を通す（回復では発動しない） */
  function afterAttackerHpChange(prev: number, next: number, state: number, mass: number) {
    return next < prev ? triggerA(next, state, mass) : { a: next, state }
  }

  // 3つの互いに排反な終端バケツ:
  //   koProb    = 防御側のみ瀕死（攻撃側生存）
  //   faintProb = 攻撃側のみ瀕死（防御側生存）
  //   bothFaint = 両者同時瀕死（反動で相手を倒しつつ自分も倒れる Gen9 ケース）
  let koProb = 0
  let faintProb = 0
  let bothFaint = 0

  type LiveSink = (
    a: number, d: number, dState: number, aState: number, dSub: number, aSub: number, p: number,
  ) => void
  interface HitMods { drain?: number; recoil?: number; drainBoosted?: boolean; bypassSubstitute?: boolean }

  /**
   * 攻撃側の技1ヒット（ロール r、確率質量 mass）を状態 (a, d, dState, aState, dSub, aSub) に適用する。
   * `attack` と `multiHit` の各ヒットで共有。判定順:
   *   1. 防御側に身代わりがあり（dSub>0）、貫通しない技なら身代わりが受ける:
   *      dealt = min(r, dSub)、身代わりHP -= dealt（0 で消滅、あふれ分は捨てる）。防御側HPは不変で
   *      撃破もきのみ判定も起きない。吸収/反動は dealt 基準で攻撃側HPへ反映（反動で瀕死はありうる）。
   *   2. それ以外は本体へ: 吸収/反動は実ダメ（防御側残HPでクランプ）基準。撃破・瀕死は終端バケツへ吸収し、
   *      生存時は両側のきのみ判定を通して sink へ流す。
   */
  function applyAttackRoll(
    a: number, d: number, dState: number, aState: number, dSub: number, aSub: number,
    mass: number, r: number, mods: HitMods, sink: LiveSink,
  ): void {
    if (dSub > 0 && mods.bypassSubstitute !== true) {
      const dealt = Math.min(r, dSub)
      const nSub = dSub - dealt
      if (nSub === 0) subD.brokenProb += mass
      let na = a
      if (mods.drain && mods.drain > 0 && dealt > 0) {
        na = clamp(a + calcDrainHeal(dealt, mods.drain, mods.drainBoosted), 0, attackerMaxHp)
      }
      if (mods.recoil && mods.recoil > 0 && dealt > 0) {
        na -= Math.max(1, Math.round(dealt * mods.recoil))
      }
      if (na <= 0) {
        faintProb += mass
        return
      }
      const ta = afterAttackerHpChange(a, na, aState, mass)
      sink(ta.a, d, dState, ta.state, nSub, aSub, mass)
      return
    }
    const nd0 = d - r
    // 吸収: 実際に与えたダメージ（防御側残HPでクランプ）に応じて攻撃側が回復
    let na = a
    const actual = Math.min(r, d)
    if (mods.drain && mods.drain > 0) {
      if (actual > 0) {
        na = clamp(a + calcDrainHeal(actual, mods.drain, mods.drainBoosted), 0, attackerMaxHp)
      }
    }
    if (mods.recoil && mods.recoil > 0 && actual > 0) {
      na -= Math.max(1, Math.round(actual * mods.recoil))
    }
    if (nd0 <= 0) {
      // 防御側撃破。反動で攻撃側も同時に瀕死しうる（Gen9: 反動は相手を倒しても適用）
      if (na <= 0) bothFaint += mass
      else koProb += mass
      return
    }
    if (na <= 0) {
      faintProb += mass
      return
    }
    const t = triggerD(nd0, dState, mass)
    const ta = afterAttackerHpChange(a, na, aState, mass)
    sink(ta.a, t.d, t.state, ta.state, dSub, aSub, mass)
  }

  /**
   * 防御側の技1ロール（被ダメ）を適用する。applyAttackRoll と対称:
   * 攻撃側に身代わりがあり貫通しないなら身代わりが受け（攻撃側HP不変・瀕死なし・きのみ判定なし）、
   * 吸収/反動は dealt 基準で防御側HPへ反映する。
   */
  function applyIncomingRoll(
    a: number, d: number, dState: number, aState: number, dSub: number, aSub: number,
    mass: number, r: number, ev: Extract<SeqEvent, { kind: 'incoming' }>, sink: LiveSink,
  ): void {
    if (aSub > 0 && ev.bypassSubstitute !== true) {
      const dealt = Math.min(r, aSub)
      const nSub = aSub - dealt
      if (nSub === 0) subA.brokenProb += mass
      let nd = d
      if (ev.drain && ev.drain > 0 && dealt > 0) {
        nd = clamp(d + calcDrainHeal(dealt, ev.drain, ev.drainBoosted), 0, defenderMaxHp)
      }
      if (ev.recoil && ev.recoil > 0 && dealt > 0) {
        nd -= Math.max(1, Math.round(dealt * ev.recoil))
      }
      if (nd <= 0) {
        koProb += mass
        return
      }
      sink(a, nd, dState, aState, dSub, nSub, mass)
      return
    }
    const na = a - r
    // 吸収: 相手（防御側）が被ダメに応じて回復（HP上昇なのできのみは発動しない）
    let nd = d
    const actual = Math.min(r, a)
    if (ev.drain && ev.drain > 0) {
      if (actual > 0) {
        nd = clamp(d + calcDrainHeal(actual, ev.drain, ev.drainBoosted), 0, defenderMaxHp)
      }
    }
    if (ev.recoil && ev.recoil > 0 && actual > 0) {
      nd -= Math.max(1, Math.round(actual * ev.recoil))
    }
    if (na <= 0) {
      // 攻撃側瀕死。防御側が自分の反動で同時に瀕死しうる
      if (nd <= 0) bothFaint += mass
      else faintProb += mass
    } else if (nd <= 0) koProb += mass
    else {
      const ta = afterAttackerHpChange(a, na, aState, mass)
      sink(ta.a, nd, dState, ta.state, dSub, aSub, mass)
    }
  }

  /**
   * 連続技1使用分をヒット単位の連鎖DPで適用する。各ヒットの後にきのみ判定が入るため、
   * ヒット間でオボン等が発動し残りのヒットは回復後のHPに当たる。
   * hitCountDist 指定時は n 発目の後に P(n)/P(≥n) の質量を出力へ移し、残りが次のヒットへ進む。
   */
  function applyMultiHit(
    src: Map<number, number>,
    ev: Extract<SeqEvent, { kind: 'multiHit' }>,
    sink: LiveSink,
  ): void {
    const hcd = ev.hitCountDist
    const pAtLeast = (n: number) =>
      hcd ? hcd.reduce((s, h) => s + (h.hits >= n ? h.prob : 0), 0) : 1
    const flush = (m: Map<number, number>, f: number) => {
      if (f <= 0) return
      for (const [key, q] of m) {
        const st = dec(key)
        sink(st.a, st.d, st.dState, st.aState, st.dSub, st.aSub, q * f)
      }
    }
    let cur = src
    if (hcd) {
      // 0発（理論上のみ）: そのまま出力
      const p0 = hcd.reduce((s, h) => s + (h.hits <= 0 ? h.prob : 0), 0)
      flush(cur, p0)
      cur = scaleMap(cur, 1 - p0)
    }
    for (let k = 0; k < ev.hits.length && cur.size > 0; k++) {
      const next = new Map<number, number>()
      const addNext: LiveSink = (na, nd, nds, nas, ndSub, naSub, q) => {
        const nk = enc(na, nd, nds, nas, ndSub, naSub)
        next.set(nk, (next.get(nk) ?? 0) + q)
      }
      for (const [key, q] of cur) {
        const st = dec(key)
        for (const [r, rp] of iterDist(ev.hits[k])) {
          applyAttackRoll(st.a, st.d, st.dState, st.aState, st.dSub, st.aSub, q * rp, r, ev, addNext)
        }
      }
      const isLast = k === ev.hits.length - 1
      const pStop = isLast ? 1 : stopRatio(hcd, k + 1, pAtLeast)
      flush(next, pStop)
      cur = scaleMap(next, 1 - pStop)
    }
  }

  const a0 = clamp(opts.attackerStartHp ?? attackerMaxHp, 0, attackerMaxHp)
  const d0 = clamp(opts.defenderStartHp ?? defenderMaxHp, 0, defenderMaxHp)

  // 初期状態でも HP ≤ threshold ならきのみを即発動
  const initD = triggerD(d0, 0, 1)
  const initA = triggerA(a0, 0, 1)
  let joint = new Map<number, number>([[enc(initA.a, initD.d, initD.state, initA.state), 1]])
  const steps: SeqStepResult[] = []

  for (let i = 0; i < events.length; i++) {
    const ev = events[i]
    const next = new Map<number, number>()
    const addLive: LiveSink = (a, d, dState, aState, dSub, aSub, p) => {
      const k = enc(a, d, dState, aState, dSub, aSub)
      next.set(k, (next.get(k) ?? 0) + p)
    }

    // みがわり: ステップ開始時に身代わりがある質量を、攻撃が受けたか貫通したかで集計
    if (hasSubstitute && (ev.kind === 'attack' || ev.kind === 'multiHit' || ev.kind === 'incoming')) {
      const targetDefender = ev.kind !== 'incoming'
      const stats = targetDefender ? subD : subA
      for (const [key, p] of joint) {
        const st = dec(key)
        if ((targetDefender ? st.dSub : st.aSub) <= 0) continue
        if (ev.bypassSubstitute === true) stats.bypassedProb += p
        else stats.hitProb += p
      }
    }

    // 連続技はヒット単位の連鎖DPをイベント単位で適用（マス単位の switch は通らない）
    if (ev.kind === 'multiHit') applyMultiHit(joint, ev, addLive)

    for (const [key, p] of joint) {
      if (ev.kind === 'multiHit') break
      const { a, d, dState, aState, dSub, aSub } = dec(key)

      switch (ev.kind) {
        case 'attack': {
          for (const [r, rp] of iterDist(ev.dmg)) {
            applyAttackRoll(a, d, dState, aState, dSub, aSub, p * rp, r, ev, addLive)
          }
          break
        }
        case 'incoming': {
          for (const [r, rp] of iterDist(ev.dmg)) {
            applyIncomingRoll(a, d, dState, aState, dSub, aSub, p * rp, r, ev, addLive)
          }
          break
        }
        case 'setupTurn': {
          addLive(a, d, dState, aState, dSub, aSub, p)
          break
        }
        case 'megaEvolve': {
          addLive(a, d, dState, aState, dSub, aSub, p)
          break
        }
        case 'substitute': {
          // 失敗: 既に身代わりあり / 現在HP ≤ floor(maxHP/4)（コスト0＝最大HP<4 も失敗）
          if (ev.side === 'defender') {
            if (dSub > 0) {
              subD.failedProb += p; subD.failedExistingProb += p
              addLive(a, d, dState, aState, dSub, aSub, p)
            } else if (dSubCost <= 0 || d <= dSubCost) {
              subD.failedProb += p
              addLive(a, d, dState, aState, dSub, aSub, p)
            } else {
              subD.createdProb += p
              const t = triggerD(d - dSubCost, dState, p)
              addLive(a, t.d, t.state, aState, dSubCost, aSub, p)
            }
          } else {
            if (aSub > 0) {
              subA.failedProb += p; subA.failedExistingProb += p
              addLive(a, d, dState, aState, dSub, aSub, p)
            } else if (aSubCost <= 0 || a <= aSubCost) {
              subA.failedProb += p
              addLive(a, d, dState, aState, dSub, aSub, p)
            } else {
              subA.createdProb += p
              const ta = triggerA(a - aSubCost, aState, p)
              addLive(ta.a, d, dState, ta.state, dSub, aSubCost, p)
            }
          }
          break
        }
        case 'painSplit': {
          if (ev.attackerHp !== undefined) {
            // 攻撃側HP固定（総合累積モード）: 防御側のみ均し、攻撃側HPは不変
            const nd0 = clamp(Math.floor((ev.attackerHp + d) / 2), 0, defenderMaxHp)
            const t = triggerD(nd0, dState, p)
            addLive(a, t.d, t.state, aState, dSub, aSub, p)
          } else {
            const v = Math.floor((a + d) / 2)
            const na = clamp(v, 0, attackerMaxHp)
            const nd0 = clamp(v, 0, defenderMaxHp)
            const t = triggerD(nd0, dState, p)
            const ta = afterAttackerHpChange(a, na, aState, p)
            addLive(ta.a, t.d, t.state, ta.state, dSub, aSub, p)
          }
          break
        }
        case 'defenderConst': {
          const nd0 = d - ev.amount
          if (nd0 <= 0) koProb += p
          else {
            const t = triggerD(nd0, dState, p)
            addLive(a, t.d, t.state, aState, dSub, aSub, p)
          }
          break
        }
        case 'attackerConst': {
          const na = a - ev.amount
          if (na <= 0) faintProb += p
          else {
            const ta = afterAttackerHpChange(a, na, aState, p)
            addLive(ta.a, d, dState, ta.state, dSub, aSub, p)
          }
          break
        }
        case 'defenderRecover': {
          addLive(a, clamp(d + ev.amount, 0, defenderMaxHp), dState, aState, dSub, aSub, p)
          break
        }
        case 'attackerRecover': {
          addLive(clamp(a + ev.amount, 0, attackerMaxHp), d, dState, aState, dSub, aSub, p)
          break
        }
        case 'rearmBerry': {
          // リサイクル等: 消費済みのきのみを未消費に戻す（はんすう予約カウントは維持）
          if ((ev.side ?? 'defender') === 'attacker') {
            if (aBerry.active && aBerry.consumedOf(aState) === 1) stepA.rearmProb += p
            addLive(a, d, dState, aBerry.pack(0, aBerry.cudOf(aState)), dSub, aSub, p)
          } else {
            if (dBerry.active && dBerry.consumedOf(dState) === 1) stepD.rearmProb += p
            addLive(a, d, dBerry.pack(0, dBerry.cudOf(dState)), aState, dSub, aSub, p)
          }
          break
        }
        case 'leechSeed': {
          // 宿り木ティック: 被ダメ側の残HPで実ダメをクランプ、同量を植え主が回復
          if (ev.direction === 'fromAttacker') {
            const actual = Math.min(ev.amount, d)
            const nd0 = d - actual
            const na = clamp(a + actual, 0, attackerMaxHp)
            if (nd0 <= 0) koProb += p
            else {
              const t = triggerD(nd0, dState, p)
              addLive(na, t.d, t.state, aState, dSub, aSub, p) // 攻撃側はHP上昇なのできのみは発動しない
            }
          } else {
            const actual = Math.min(ev.amount, a)
            const na = a - actual
            const nd = clamp(d + actual, 0, defenderMaxHp)
            if (na <= 0) faintProb += p
            else {
              const ta = afterAttackerHpChange(a, na, aState, p)
              addLive(ta.a, nd, dState, ta.state, dSub, aSub, p) // 防御側はHP上昇なのできのみは発動しない
            }
          }
          break
        }
      }
    }

    joint = next

    // 攻撃・補助技イベント = ターン境界。はんすう再発動・しゅうかく再装填を両側独立に処理。
    // noTurnBoundary 付き攻撃（1ターン内の中間ヒット）はターンを終了させない。
    const isTurnBoundary =
      ((ev.kind === 'attack' || ev.kind === 'multiHit') && ev.noTurnBoundary !== true) ||
      ev.kind === 'setupTurn' || ev.kind === 'substitute'
    const needsBoundary =
      (dBerry.active && (dBerry.cudEnabled || dBerry.harvestChance > 0)) ||
      (aBerry.active && (aBerry.cudEnabled || aBerry.harvestChance > 0))
    if (isTurnBoundary && needsBoundary) {
      const after = new Map<number, number>()
      const addAfter = (
        a: number, d: number, dState: number, aState: number, dSub: number, aSub: number, p: number,
      ) => {
        const k = enc(a, d, dState, aState, dSub, aSub)
        after.set(k, (after.get(k) ?? 0) + p)
      }
      for (const [key, p] of joint) {
        const { a, d, dState, aState, dSub, aSub } = dec(key)

        // はんすう: cud カウントダウン（2→1、1→今ターン末に再回復）
        let nd = d
        let dCud = dBerry.cudOf(dState)
        if (dBerry.cudEnabled) {
          if (dCud === 1) {
            nd = Math.min(defenderMaxHp, nd + dBerry.amount); dCud = 0
            stepD.triggerProb += p; stepD.cudProb += p; stepD.healExpected += p * (nd - d)
          }
          else if (dCud === 2) { dCud = 1 }
        }
        let na = a
        let aCud = aBerry.cudOf(aState)
        if (aBerry.cudEnabled) {
          if (aCud === 1) {
            na = Math.min(attackerMaxHp, na + aBerry.amount); aCud = 0
            stepA.triggerProb += p; stepA.cudProb += p; stepA.healExpected += p * (na - a)
          }
          else if (aCud === 2) { aCud = 1 }
        }

        // しゅうかく/ものひろい: 消費済みなら確率で再装填（両側独立＝確率は積）
        if (dBerry.active && dBerry.consumedOf(dState) === 1) stepD.rearmProb += p * dBerry.harvestChance
        if (aBerry.active && aBerry.consumedOf(aState) === 1) stepA.rearmProb += p * aBerry.harvestChance
        for (const db of harvestBranches(dBerry, dBerry.consumedOf(dState), dCud)) {
          for (const ab of harvestBranches(aBerry, aBerry.consumedOf(aState), aCud)) {
            addAfter(na, nd, db.state, ab.state, dSub, aSub, p * db.prob * ab.prob)
          }
        }
      }
      joint = after
    }

    // ステップ後の周辺分布を記録（きのみ状態は集約）
    const aDist = new Map<number, number>()
    const dDist = new Map<number, number>()
    let bothAlive = 0
    for (const [key, p] of joint) {
      const { a, d, dSub, aSub } = dec(key)
      aDist.set(a, (aDist.get(a) ?? 0) + p)
      dDist.set(d, (dDist.get(d) ?? 0) + p)
      bothAlive += p
      if (hasSubstitute) {
        if (dSub > 0) recordSubUp(subD, dSub, p)
        if (aSub > 0) recordSubUp(subA, aSub, p)
      }
    }
    const step: SeqStepResult = {
      label: opts.labels?.[i] ?? `ステップ ${i + 1}`,
      attackerHpDist: aDist,
      defenderHpDist: dDist,
      // 表示用: 両者瀕死は撃破・瀕死の両方にカウント
      koProb: Math.min(1, koProb + bothFaint),
      faintProb: Math.min(1, faintProb + bothFaint),
      bothAliveProb: bothAlive,
    }
    if (dBerry.active || aBerry.active) {
      step.berry = { defender: stepD, attacker: stepA }
      totalD.expectedTriggers += stepD.triggerProb
      totalD.healExpected += stepD.healExpected
      totalA.expectedTriggers += stepA.triggerProb
      totalA.healExpected += stepA.healExpected
      stepD = newBerryStats()
      stepA = newBerryStats()
    }
    if (hasSubstitute) {
      step.substitute = { defender: subD, attacker: subA }
      subD = newSubStats()
      subA = newSubStats()
    }
    steps.push(step)
  }

  let bothAlive = 0
  for (const p of joint.values()) bothAlive += p

  const attackerFaintProb = faintProb + bothFaint
  const result: BattleSequenceResult = {
    steps,
    defenderKoProb: Math.min(1, koProb + bothFaint),
    attackerFaintProb: Math.min(1, attackerFaintProb),
    bothFaintProb: Math.min(1, bothFaint),
    attackerSurviveProb: Math.min(1, 1 - attackerFaintProb),
    bothAliveProb: bothAlive,
  }
  if (dBerry.active || aBerry.active) {
    result.berrySummary = {
      ...(dBerry.active ? { defender: totalD } : {}),
      ...(aBerry.active ? { attacker: totalA } : {}),
    }
  }
  return result
}

/**
 * バトルシーケンス結果から、防御側への累積ダメージ分布を導出する。
 * （総合累積のヒストグラム・撃破率に使用）
 *
 * - 生存マス: ダメージ = defenderMaxHp - 残HP
 * - 撃破マス (koProb): しきい値 defenderMaxHp に集約（オーバーキルの裾は畳む = 簡潔優先）
 *
 * 攻撃側生存マス（faint なし前提＝総合累積）の防御側周辺分布を使う。
 * @returns ダメージ値 -> 確率 の Map（総和は live + ko = 1、faint=0 の前提）
 */
export function extractDefenderDamageDistribution(
  result: BattleSequenceResult,
  defenderMaxHp: number,
): Map<number, number> {
  const out = new Map<number, number>()
  const last = result.steps[result.steps.length - 1]
  if (last) {
    for (const [hp, p] of last.defenderHpDist) {
      const dmg = defenderMaxHp - hp
      out.set(dmg, (out.get(dmg) ?? 0) + p)
    }
  }
  if (result.defenderKoProb > 0) {
    out.set(defenderMaxHp, (out.get(defenderMaxHp) ?? 0) + result.defenderKoProb)
  }
  return out
}
