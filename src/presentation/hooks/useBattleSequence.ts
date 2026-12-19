import { useMemo } from 'react'
import { applyTypeLoss, TYPE_LOSS_MOVES } from '@/domain/calculators/TypeLoss'
import {
  useAttackerStore, useDefenderStore, abilityActivatedFor, isFlashFireCarried, type PokemonStore,
} from '@/presentation/store/pokemonStore'
import { useFieldStore } from '@/presentation/store/fieldStore'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import {
  useProgressionStore,
  hasSequenceImpact,
  type ProgressionEvent,
} from '@/presentation/store/progressionStore'
import { calculateMoveResults } from '@/application/usecases/CalculateMoveResultsUseCase'
import { getVariableMultiHitDist } from '@/domain/calculators/KoProbabilityCalc'
import { executeDamageCalculation, type PokemonBattleState } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { calculateHP } from '@/domain/calculators/StatCalculator'
import {
  runBattleSequence,
  type SeqEvent,
  type BattleSequenceResult,
  type SeqStepSubstituteStats,
} from '@/domain/calculators/BattleSequenceCalc'
import { resolveSubstituteBypass } from '@/domain/calculators/SubstituteBypass'
import {
  expandAttackEvent, needsCritPass, resolveAttackBypassesSubstitute,
} from '@/presentation/hooks/expandAttackEvent'
import { recoilRateForMove } from '@/domain/calculators/RecoilCalc'
import { resolveGlaiveRushDoubling, glaiveRushScaleOf } from '@/domain/calculators/GlaiveRushState'
import { toBerryOption } from '@/presentation/hooks/berryOption'
import { makeIsContactAttack } from '@/presentation/hooks/isContactAttack'
import { makeIsSheerForceAttack } from '@/presentation/hooks/isSheerForceAttack'
import { impliedPassivesFromStores } from '@/presentation/hooks/useEffectivePassiveEffects'
import { mergePassiveEffects } from '@/domain/calculators/ImpliedPassiveEffects'
import {
  buildPassiveSchedule,
  autoItemToSeqEvent,
  autoItemLabel,
  turnEndItemsAfter,
  type AutoEventItem,
  type PassiveSchedule,
} from '@/domain/calculators/PassiveEffectExpansion'
import { computeTurnRanges } from '@/domain/models/PassiveEffect'
import type { BaseStats, TypeName } from '@/domain/models/Pokemon'

export interface ResolvedEvent {
  event: ProgressionEvent
  label: string
  /** このイベントが解決できなかった理由 */
  error?: string
  /** 常時効果から自動展開された行（ユーザーが並べ替え・削除できない） */
  auto?: true
  /** 自動行の適用ターン（0 = 開始時） */
  turn?: number
  /** きょけんとつげき後の状態により、このイベントのダメージが自動で2倍になったか */
  glaiveRushDoubled?: boolean
  /** 被ダメ技の発数・吸収・反動の表示 */
  incomingEffects?: string
}

/** タイムラインに描画するきのみ発動の読み取り専用行（1ステップ・片側ぶん） */
export interface BerryGhostItem {
  side: 'attacker' | 'defender'
  /** 発動したステップのラベル（usages 展開・自動行のラベルを含む） */
  stepLabel: string
  /** そのステップの SeqEvent 種別（multiHit なら連続技の途中で発動しうる） */
  stepKind: SeqEvent['kind']
  /** このステップ中に発動した確率（はんすう再回復を含む） */
  triggerProb: number
  /** triggerProb のうち、はんすうのターン末再回復による分 */
  cudProb: number
  /** 期待回復量 */
  healExpected: number
  /** このステップで再装填（しゅうかく / リサイクル）された確率 */
  rearmProb: number
  /** 設定上の回復量 */
  amount: number
  cudChew: boolean
}

/** タイムラインに描画するみがわりの読み取り専用行（1ステップ・片側ぶん） */
export interface SubstituteGhostItem {
  side: 'attacker' | 'defender'
  stepLabel: string
  stepKind: SeqEvent['kind']
  /** エンジンのステップ統計そのまま（確率は分布全体に対する質量） */
  stats: SeqStepSubstituteStats
  /** 貫通理由（このステップの攻撃が貫通しうる場合のみ。例: 'すじがねいり' / '音技'） */
  bypassReason?: string
}

/** 先頭（開始時の常時効果）に属するステップのきのみ行のキー */
export const BERRY_ROWS_START_KEY = '__start__'
/** 末尾（追加ターンの常時効果）に属するステップのきのみ行のキー */
export const BERRY_ROWS_TRAILING_KEY = '__trailing__'

/** 表示対象とする最小確率（0.05%） */
const BERRY_ROW_EPS = 0.0005

const SUBSTITUTE_ROW_EPS = 0.0005

/** そのステップでみがわりに関する出来事（作成/失敗・被弾・破壊・貫通）があったか */
function hasSubstituteActivity(s: SeqStepSubstituteStats): boolean {
  return s.createdProb > SUBSTITUTE_ROW_EPS || s.failedProb > SUBSTITUTE_ROW_EPS
    || s.hitProb > SUBSTITUTE_ROW_EPS || s.brokenProb > SUBSTITUTE_ROW_EPS
    || s.bypassedProb > SUBSTITUTE_ROW_EPS
}

/** 攻撃側の特性が みがわり貫通 特性ならその名前（表示用）。それ以外は '特性' */
function attackerBypassAbilityName(ability: string): string {
  return resolveSubstituteBypass({ attackerAbility: ability, move: { flags: {} } }).bypass ? ability : '特性'
}

export interface BattleSequenceComputed {
  /** シーケンス出力（生存率・各ステップHP）を表示すべきか */
  showSequence: boolean
  attackerMaxHp: number
  defenderMaxHp: number
  resolved: ResolvedEvent[]
  result: BattleSequenceResult | null
  /**
   * 各与ダメを急所率で混合したうえで同じ時系列を再実行した結果。
   * 通常パスと分布が変わりえない構成（急所混合が不要）のときは `result` と同一参照。
   * `result` が null のときは null。
   */
  critResult: BattleSequenceResult | null
  /**
   * 常時効果の展開スケジュール（V3.18.0）。UI は start / afterEvent / trailing を
   * ゴースト行の描画に使う（`PassiveEffectExpansion.ts` 参照）。
   */
  passiveSchedule: PassiveSchedule
  /**
   * きのみ発動の行（`result` のステップ統計から導出）。キーは発動ステップが属する
   * progression event の id（開始時の自動行は `BERRY_ROWS_START_KEY`、末尾は `BERRY_ROWS_TRAILING_KEY`）。
   */
  berryRowsByEventId: Record<string, BerryGhostItem[]>
  /** きのみの全体統計（`result.berrySummary`） */
  berrySummary: BattleSequenceResult['berrySummary']
  /**
   * みがわりの行（`result` のステップ統計から導出。キーは `berryRowsByEventId` と同じ）。
   * 時系列に みがわり イベントが無ければ空。
   */
  substituteRowsByEventId: Record<string, SubstituteGhostItem[]>
}

const EMPTY_SCHEDULE: PassiveSchedule = {
  start: [], afterEvent: {}, trailing: [],
  turnEnd: {}, turnEndOwner: {}, turnEndByEventId: {}, perAttackByTurn: {}, perAttackByEventId: {},
  totalTurns: 0,
}

function toBattleState(s: PokemonStore): PokemonBattleState {
  return {
    baseStats: s.baseStats,
    types: s.types,
    sp: s.sp,
    statNatures: s.statNatures,
    abilityName: s.effectiveAbility,
    itemName: s.itemName,
    speciesName: s.pokemonName,
    ranks: s.ranks,
    status: s.status,
    abilityActivated: s.abilityActivated,
    supremeOverlordBoost: s.supremeOverlordBoost,
    proteanType: s.proteanType,
    proteanStab: s.proteanStab,
    weight: s.weight,
    chargeActive: s.chargeActive,
    flashFireBoosted: isFlashFireCarried(s),
    metronomeMultiplier: s.metronomeMultiplier,
    grounded: s.grounded,
    // glaiveRushVulnerable は載せない: 手動トグルは時系列の位置で有効期間が決まるため
    // `resolveGlaiveRushDoubling` の初期値として扱い、被ダメ計算時に明示的に渡す
  }
}

/** もえつきる・でんこうそうげき の使用後、使用者から該当タイプを取り除いた状態を返す */
function afterTypeLossMove(state: PokemonBattleState, moveName: string | undefined): PokemonBattleState {
  const key = moveName ? TYPE_LOSS_MOVES[moveName] : undefined
  if (!key) return state
  const types = applyTypeLoss(state.types, { [key]: true })
  return types === state.types ? state : { ...state, types }
}

function toBaseBattleState(s: PokemonStore): PokemonBattleState {
  const base = s.pokemonId != null ? PokemonRepository.findById(s.pokemonId) : undefined
  if (!base) return toBattleState(s)
  return {
    ...toBattleState(s),
    baseStats: base.baseStats as BaseStats,
    // パネルのタイプ消失トグルは時系列の初期状態として扱う
    types: applyTypeLoss(base.types as TypeName[], s),
    abilityName: s.abilityName,
    weight: base.weight,
    // もらいびの「ほのお威力アップ状態」は時系列全体の初期状態: メガシンカ前は特性もらいび＋条件ON の従来経路
    abilityActivated: abilityActivatedFor(s.abilityName, s.flashFireBoosted),
    flashFireBoosted: false,
  }
}

function toMegaBattleState(s: PokemonStore, megaKey: string): PokemonBattleState {
  const mega = PokemonRepository.getMegaByKey(megaKey)
  const base = s.pokemonId != null ? PokemonRepository.findById(s.pokemonId) : undefined
  if (!mega) return toBattleState(s)
  return {
    ...toBattleState(s),
    baseStats: mega.baseStats as BaseStats,
    // メガシンカ（フォルムチェンジ）で もえつきる・でんこうそうげき のタイプ消失は元に戻る
    types: applyTypeLoss(mega.types as TypeName[], { roostActive: s.roostActive }),
    abilityName: mega.ability,
    weight: mega.weight !== undefined ? mega.weight : (base?.weight ?? s.weight),
    abilityActivated: abilityActivatedFor(mega.ability, s.flashFireBoosted),
    // メガシンカ後も もらいびの状態を引き継ぐ（2026/12/2 調整）
    flashFireBoosted: isFlashFireCarried({
      flashFireBoosted: s.flashFireBoosted, abilityName: s.abilityName, effectiveAbility: mega.ability,
    }),
  }
}

export function useBattleSequence(): BattleSequenceComputed {
  const attacker = useAttackerStore()
  const defender = useDefenderStore()
  const field = useFieldStore()
  const events = useProgressionStore(s => s.events)
  const defenderBerryCfg = useProgressionStore(s => s.defenderBerry)
  const attackerBerryCfg = useProgressionStore(s => s.attackerBerry)
  const attackerStartHp = useProgressionStore(s => s.attackerStartHp)
  const defenderStartHp = useProgressionStore(s => s.defenderStartHp)
  const passiveEffects = useProgressionStore(s => s.passiveEffects)

  return useMemo(() => {
    const attackerMaxHp = attacker.baseStats.hp > 0
      ? calculateHP(attacker.baseStats.hp, attacker.sp.hp) : 0
    const defenderMaxHp = defender.baseStats.hp > 0
      ? calculateHP(defender.baseStats.hp, defender.sp.hp) : 0

    // 手動の常時効果 + パネル状態（持ち物・状態異常・特性）からの導出効果。
    // メガシンカイベントがあってもライブストアの値で導出する（既知の簡略化）
    const effectivePassives = mergePassiveEffects(
      passiveEffects,
      impliedPassivesFromStores(attacker, defender),
    )

    const showSequence = hasSequenceImpact({
      events, attackerStartHp, passiveEffects: effectivePassives, attackerBerry: attackerBerryCfg,
    })
    // 防御側だけの常時効果は攻守シミュレーションを表示しないが、総合累積には反映するため
    // 計算自体は実行する（useAccumulatedDamage が result を再利用する）
    // きのみ設定時も同様に計算する（時系列にきのみ発動行を出すため。showSequence は変えない）
    const hasBerry = defenderBerryCfg.amount > 0 || attackerBerryCfg.amount > 0
    // 防御側のみがわりだけの構成も、時系列のみがわり行のために計算する（showSequence は変えない）
    const hasSubstitute = events.some(ev => ev.kind === 'substitute')
    const shouldCompute = showSequence || effectivePassives.length > 0 || hasBerry || hasSubstitute

    if (!shouldCompute || !attacker.pokemonId || !defender.pokemonId) {
      return {
        showSequence: false, attackerMaxHp, defenderMaxHp,
        resolved: [], result: null, critResult: null, passiveSchedule: EMPTY_SCHEDULE,
        berryRowsByEventId: {}, berrySummary: undefined, substituteRowsByEventId: {},
      }
    }

    // 常時効果の展開スケジュール（ターン境界は events の attack usages / setupTurn で決まる）
    const passiveSchedule = buildPassiveSchedule(events, effectivePassives, {
      attackerMaxHp,
      defenderMaxHp,
      attackerTypes: attacker.types,
      defenderTypes: defender.types,
      // ゴツゴツメット等の接触限定効果は、そのイベントの技が接触技のときだけ展開する
      isContactAttack: makeIsContactAttack(events),
      // ちからずく対象の技では いのちのたま の反動を展開しない
      isSheerForceAttack: makeIsSheerForceAttack(events, attacker.effectiveAbility, defender.effectiveAbility),
    })

    const battleField = {
      weather: field.weather,
      terrain: field.terrain,
      isReflect: field.isReflect,
      isLightScreen: field.isLightScreen,
      isAuroraVeil: field.isAuroraVeil,
      isTrickRoom: field.isTrickRoom,
      isGravity: field.isGravity,
    }

    const attackerHasMegaEvent = events.some(ev => ev.kind === 'megaEvolve' && ev.side === 'attacker')
    const defenderHasMegaEvent = events.some(ev => ev.kind === 'megaEvolve' && ev.side === 'defender')
    let seqAttacker = attackerHasMegaEvent ? toBaseBattleState(attacker) : toBattleState(attacker)
    let seqDefender = defenderHasMegaEvent ? toBaseBattleState(defender) : toBattleState(defender)

    // 防御側の技（攻守入替）で攻撃側への被ダメロールを算出
    // glaiveRushVulnerable: 攻撃側が きょけんとつげき 使用後（攻守入替後は「防御側」が攻撃側）
    function incomingRolls(moveName: string, crit: boolean, glaiveRushVulnerable: boolean) {
      const move = MoveRepository.findByName(moveName)
      if (!move || move.category === '変化') return null

      let m = move
      const slot = defender.moves.indexOf(moveName)
      const powerOverride = slot >= 0 ? defender.movePowers[slot] : null
      if (powerOverride !== null && m.powerOptions?.includes(powerOverride)) {
        m = { ...m, power: powerOverride }
      }

      const target = glaiveRushVulnerable ? { ...seqAttacker, glaiveRushVulnerable: true } : seqAttacker
      try {
        const multi = m.multiHit
        if (!multi) {
          const res = executeDamageCalculation({
            attacker: seqDefender, defender: target, move: m, field: battleField,
            isCritical: crit || m.alwaysCrit === true,
          })
          return { dmg: Array.from(res.rolls) }
        }

        // 与ダメと同じ初撃補正・段階威力・防御ランク変化を使い、1使用を1イベントで渡す。
        const [row] = calculateMoveResults({
          attacker: {
            ...seqDefender, moves: [moveName, null, null, null],
            movePowers: [powerOverride, null, null, null],
          },
          defender: target, field: battleField,
        })
        if (!row) return null
        const first = crit ? row.critResult : row.result
        const raw = (crit ? row.rawCritResult : row.rawResult) ?? first
        const perHit = crit
          ? row.critPerHitResults ?? row.weakArmorCritPerHitResults
          : row.perHitResults ?? row.weakArmorPerHitResults
        const tail = crit ? row.weakArmorVariableRawCritResults : row.weakArmorVariableRawResults
        let hitCountDist
        let count: number
        if (multi.type === 'variable') {
          hitCountDist = getVariableMultiHitDist(seqDefender.abilityName, seqDefender.itemName)
          count = Math.max(...hitCountDist.map(d => d.hits))
        } else {
          count = multi.type === 'fixed' ? multi.count : multi.powers.length
        }
        const hits = Array.from({ length: count }, (_, i) => {
          const hit = perHit?.[i] ?? (i === 0 ? first : i === 1 ? raw : tail?.[i - 2] ?? raw)
          return Array.from(hit.rolls)
        })
        return { dmg: hits[0], hits, hitCountDist }
      } catch {
        return null
      }
    }

    // きょけんとつげき後の被ダメ2倍。各パネルの手動トグルが時系列の初期状態
    // （攻撃側トグルは最初の attack まで、防御側トグルは最初の incoming まで有効）
    const glaiveScales = resolveGlaiveRushDoubling(events, {
      initialAttackerVulnerable: attacker.glaiveRushVulnerable,
      initialDefenderVulnerable: defender.glaiveRushVulnerable,
    })

    // イベント id → ターン範囲（attack は usages 分のターンを占有）
    const turnRanges = new Map(computeTurnRanges(events).map(r => [r.eventId, r]))
    const turnStartOf = (id: string) => turnRanges.get(id)?.startTurn ?? 0

    const seqEvents: SeqEvent[] = []
    const critSeqEvents: SeqEvent[] = []
    const labels: string[] = []
    /** 各 SeqEvent ステップが属する progression event の id（きのみ行の配置先） */
    const stepEventIds: string[] = []
    /** ステップ添字 → そのステップの攻撃のみがわり貫通理由（貫通する攻撃のみ） */
    const stepBypassReasons = new Map<number, string>()
    let currentOwner = BERRY_ROWS_START_KEY
    const resolved: ResolvedEvent[] = []

    /** 与ダメ以外のイベントは通常パス・急所込みパスで完全に同一 */
    function pushSeq(ev: SeqEvent, label: string) {
      seqEvents.push(ev)
      critSeqEvents.push(ev)
      labels.push(label)
      stepEventIds.push(currentOwner)
    }

    let autoSeq = 1

    /** 自動展開項目を SeqEvent + resolved 行として流し込む */
    function pushAuto(items: AutoEventItem[] | undefined, seq: number) {
      if (!items || items.length === 0) return
      items.forEach((item, i) => {
        const label = autoItemLabel(item)
        const seqEv = autoItemToSeqEvent(item)
        pushSeq(seqEv, label)
        // resolved 行は既存の描画（SequenceResultPanel / ステップ表）と同じ形を保つため
        // 合成 ProgressionEvent（id は auto: プレフィックス）を持たせる
        const synthetic = { ...seqEv, id: `auto:${item.effectId}:${item.turn}:${seq}-${i}` } as ProgressionEvent
        resolved.push({ event: synthetic, label, auto: true, turn: item.turn })
      })
    }

    /**
     * ターン開始イベント以外の直後に走る自動項目（防御側 perAttack → このイベントに割り当てられたターン末）。
     * ターン末項目の割り当ては固定化行の order を考慮済み（`assignTurnEndItems`）
     */
    function pushAutoAfterEvent(ev: ProgressionEvent) {
      pushAuto(passiveSchedule.perAttackByEventId[ev.id], autoSeq++)
      pushAuto(turnEndItemsAfter(passiveSchedule, ev.id), autoSeq++)
    }

    // start タイミングは時系列の先頭
    pushAuto(passiveSchedule.start, 0)

    let firstHadMultiscale = false
    let attackSeen = 0

    for (const ev of events) {
      currentOwner = ev.id
      switch (ev.kind) {
        case 'attack': {
          if (attackSeen === 0) firstHadMultiscale = ev.hadMultiscale
          attackSeen++
          // 吸収率: 加算時に保存した技名から取得（label はポケモン名込みのため不可）
          const move = ev.moveName ? MoveRepository.findByName(ev.moveName) : undefined
          const drainRate = move?.drain
          const drainBoosted = seqAttacker.itemName === 'おおきなねっこ'
          const recoilRate = recoilRateForMove(move, seqAttacker.abilityName)
          const drainTag = drainRate ? `（吸収${Math.round(drainRate * 100)}%）` : ''
          const recoilTag = recoilRate ? `（反動${Math.round(recoilRate * 100)}%）` : ''
          const critTag = ev.isForcedCrit ? '（急所）' : ''
          const glaive = glaiveRushScaleOf(glaiveScales, ev.id)
          const glaiveTag = glaive.doubled ? '（被ダメ2倍）' : ''
          // usages 展開（マルチスケイル/半減実: 全体の1発目のみ rolls、以降 rawRolls）。
          // 攻撃側HPを実HPで追跡するモードなので吸収・反動も SeqEvent に載せる。
          // みがわり貫通: 加算時に保存した判定（旧データは技の音技フラグ）
          const bypassSubstitute = resolveAttackBypassesSubstitute(ev)
          const bypassReason = bypassSubstitute
            ? (move?.flags?.sound === true ? '音技' : attackerBypassAbilityName(attacker.effectiveAbility))
            : undefined
          const expanded = expandAttackEvent(ev, {
            mode: 'sequenceTrackedAttacker',
            bypassSubstitute,
            isFirstOverall: attackSeen === 1,
            firstHadMultiscale,
            drain: drainRate,
            drainBoosted,
            recoil: recoilRate,
            damageScale: glaive.factor,
          })
          // expanded.normal / expanded.crit はどちらも必ず usages 個（ラベルと1:1）。
          // 連続技・おやこあいは1使用=1つの multiHit にまとまっている
          const usageTag = ev.usages > 1 ? ` ×${ev.usages}` : ''
          resolved.push({
            event: ev,
            label: `与ダメ ${ev.label}${critTag}${glaiveTag}${drainTag}${recoilTag}${usageTag}`,
            glaiveRushDoubled: glaive.doubled,
          })
          const attackTurnStart = turnStartOf(ev.id)
          expanded.normal.forEach((seqEv, u) => {
            const usageSuffix = ev.usages > 1 ? ` ${u + 1}/${ev.usages}` : ''
            if (bypassReason) stepBypassReasons.set(seqEvents.length, bypassReason)
            seqEvents.push(seqEv)
            critSeqEvents.push(expanded.crit[u])
            labels.push(`与ダメ ${ev.label}${critTag}${glaiveTag}${drainTag}${recoilTag}${usageSuffix}`)
            stepEventIds.push(ev.id)
            const turn = attackTurnStart + u
            // 攻撃側 perAttack（いのちのたま等）→ そのターンのターン末 の順で適用
            pushAuto(passiveSchedule.perAttackByTurn[turn], autoSeq++)
            pushAuto(turnEndItemsAfter(passiveSchedule, ev.id, turn), autoSeq++)
          })
          // もえつきる・でんこうそうげき: 使用後は攻撃側がそのタイプを失う（以降の被ダメ計算に反映）
          seqAttacker = afterTypeLossMove(seqAttacker, ev.moveName)
          break
        }
        case 'painSplit': {
          // シーケンスモードでは追跡中の攻撃側HP同時分布を使って両者を均す
          pushSeq({ kind: 'painSplit' }, '痛み分け（両者HP平均化）')
          resolved.push({ event: ev, label: `痛み分け（両者HP平均化）` })
          break
        }
        case 'incoming': {
          if (!ev.moveName) {
            resolved.push({ event: ev, label: '攻撃側被ダメ（技未選択）', error: '防御側の技を選択してください' })
            break
          }
          const incomingDoubled = glaiveRushScaleOf(glaiveScales, ev.id).doubled
          const rolls = incomingRolls(ev.moveName, ev.crit, incomingDoubled)
          if (!rolls) {
            resolved.push({ event: ev, label: `攻撃側被ダメ ${ev.moveName}`, error: '計算できませんでした' })
            break
          }
          const move = MoveRepository.findByName(ev.moveName)
          const drain = move?.drain
          const drainBoosted = seqDefender.itemName === 'おおきなねっこ'
          const recoil = recoilRateForMove(move, seqDefender.abilityName)
          const drainTag = drain ? `（防御側吸収${Math.round(drain * 100)}%${drainBoosted ? '・おおきなねっこ' : ''}）` : ''
          const recoilTag = recoil ? `（防御側反動${Math.round(recoil * 100)}%）` : ''
          const glaiveTag = incomingDoubled ? '（被ダメ2倍）' : ''
          const minHits = rolls.hitCountDist?.[0].hits ?? rolls.hits?.length
          const hitTag = rolls.hits
            ? `（${minHits === rolls.hits.length ? '' : minHits + '〜'}${rolls.hits.length}発）` : ''
          const label = `攻撃側被ダメ ${ev.moveName}${hitTag}${ev.crit ? '（急所）' : ''}${glaiveTag}${drainTag}${recoilTag}`
          // みがわり貫通: その時点（メガシンカ前後）の防御側の実効特性と技で判定
          const bypass = move
            ? resolveSubstituteBypass({ attackerAbility: seqDefender.abilityName, move })
            : { bypass: false, reason: null }
          if (bypass.bypass) {
            stepBypassReasons.set(seqEvents.length, bypass.reason === 'sound' ? '音技' : seqDefender.abilityName)
          }
          pushSeq({
            kind: 'incoming', ...rolls, drain, drainBoosted, recoil,
            ...(bypass.bypass ? { bypassSubstitute: true } : {}),
          }, label)
          resolved.push({
            event: ev, label, glaiveRushDoubled: incomingDoubled,
            incomingEffects: hitTag + drainTag + recoilTag,
          })
          // 防御側が もえつきる・でんこうそうげき を使った後は、防御側の以降の技でタイプ一致が消える
          seqDefender = afterTypeLossMove(seqDefender, ev.moveName)
          break
        }
        case 'setupTurn': {
          const side = ev.side === 'attacker' ? '攻撃側' : '防御側'
          const label = ev.label?.trim() || `${side}補助技使用`
          pushSeq({ kind: 'setupTurn', side: ev.side }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'substitute': {
          const label = `みがわり（${ev.side === 'attacker' ? '攻撃側' : '防御側'}）`
          pushSeq({ kind: 'substitute', side: ev.side }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'megaEvolve': {
          const side = ev.side === 'attacker' ? '攻撃側' : '防御側'
          const mega = PokemonRepository.getMegaByKey(ev.megaKey)
          const label = `${side}メガシンカ${mega ? `（${mega.name}）` : ''}`
          if (ev.side === 'attacker') {
            seqAttacker = toMegaBattleState(attacker, ev.megaKey)
          } else {
            seqDefender = toMegaBattleState(defender, ev.megaKey)
          }
          pushSeq({ kind: 'megaEvolve', side: ev.side }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'defenderConst': {
          const label = ev.label ?? `防御側ダメ ${ev.amount}`
          pushSeq({ kind: 'defenderConst', amount: ev.amount }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'attackerConst': {
          const label = ev.label ?? `攻撃側ダメ ${ev.amount}`
          pushSeq({ kind: 'attackerConst', amount: ev.amount }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'defenderRecover': {
          const label = ev.label ?? `防御側回復 ${ev.amount}`
          pushSeq({ kind: 'defenderRecover', amount: ev.amount }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'attackerRecover': {
          const label = ev.label ?? `攻撃側回復 ${ev.amount}`
          pushSeq({ kind: 'attackerRecover', amount: ev.amount }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'rearmBerry': {
          const label = `リサイクル（${ev.side === 'attacker' ? '攻撃側' : '防御側'}きのみ再装填）`
          pushSeq({ kind: 'rearmBerry', side: ev.side }, label)
          resolved.push({ event: ev, label })
          break
        }
        case 'leechSeed': {
          // 1ティック分を SeqEvent に変換。amount 未指定なら被ダメ側の実最大HP/8
          const targetHp = ev.direction === 'fromAttacker' ? defenderMaxHp : attackerMaxHp
          const amount = ev.amount ?? Math.max(1, Math.floor(targetHp / 8))
          const arrow = ev.direction === 'fromAttacker' ? '攻→防' : '防→攻'
          const label = ev.label ? `${ev.label}（${arrow} ${amount}）` : `宿り木 ${arrow} (${amount})`
          pushSeq({ kind: 'leechSeed', direction: ev.direction, amount }, label)
          resolved.push({ event: ev, label })
          break
        }
      }
      // attack は usage 単位で内部処理済み。それ以外はイベント直後に自動項目を挟む
      if (ev.kind !== 'attack') pushAutoAfterEvent(ev)
    }

    // count が既存ターン数を超えた分は末尾に追加ターンとして続ける
    currentOwner = BERRY_ROWS_TRAILING_KEY
    pushAuto(passiveSchedule.trailing, autoSeq++)

    if (seqEvents.length === 0 || attackerMaxHp === 0 || defenderMaxHp === 0) {
      return {
        showSequence, attackerMaxHp, defenderMaxHp, resolved,
        result: null, critResult: null, passiveSchedule,
        berryRowsByEventId: {}, berrySummary: undefined, substituteRowsByEventId: {},
      }
    }

    // オボン/混乱実: HP≤しきい値 で1回限り自動発動（はんすう・しゅうかく対応）。両側独立。
    const runOpts = {
      attackerStartHp: attackerStartHp ?? undefined,
      defenderStartHp: defenderStartHp ?? undefined,
      defenderBerry: toBerryOption(defenderBerryCfg, defenderMaxHp),
      attackerBerry: toBerryOption(attackerBerryCfg, attackerMaxHp),
    }
    const result = runBattleSequence(seqEvents, attackerMaxHp, defenderMaxHp, { ...runOpts, labels })
    // 急所混合で分布が変わりうるときだけ2回目を実行（変わらないなら同一参照でよい）
    const critResult = needsCritPass(events)
      ? runBattleSequence(critSeqEvents, attackerMaxHp, defenderMaxHp, runOpts)
      : result

    // きのみ発動行: ステップ統計 → 発動ステップが属するイベントの直後
    const berryRowsByEventId: Record<string, BerryGhostItem[]> = {}
    result.steps.forEach((step, i) => {
      if (!step.berry) return
      const sides = [
        ['defender', step.berry.defender, defenderBerryCfg],
        ['attacker', step.berry.attacker, attackerBerryCfg],
      ] as const
      for (const [side, stats, cfg] of sides) {
        if (cfg.amount <= 0) continue
        if (stats.triggerProb <= BERRY_ROW_EPS && stats.rearmProb <= BERRY_ROW_EPS) continue
        const key = stepEventIds[i] ?? BERRY_ROWS_TRAILING_KEY
        ;(berryRowsByEventId[key] ??= []).push({
          side,
          stepLabel: step.label,
          stepKind: seqEvents[i].kind,
          triggerProb: stats.triggerProb,
          cudProb: stats.cudProb,
          healExpected: stats.healExpected,
          rearmProb: stats.rearmProb,
          amount: cfg.amount,
          cudChew: cfg.cudChew,
        })
      }
    })

    // みがわり行: 作成/失敗・身代わりが受けた・貫通 のあったステップ → 属するイベントの直後
    const substituteRowsByEventId: Record<string, SubstituteGhostItem[]> = {}
    result.steps.forEach((step, i) => {
      if (!step.substitute) return
      const sides = [
        ['defender', step.substitute.defender],
        ['attacker', step.substitute.attacker],
      ] as const
      for (const [side, stats] of sides) {
        if (!hasSubstituteActivity(stats)) continue
        const key = stepEventIds[i] ?? BERRY_ROWS_TRAILING_KEY
        const reason = stats.bypassedProb > SUBSTITUTE_ROW_EPS ? stepBypassReasons.get(i) : undefined
        ;(substituteRowsByEventId[key] ??= []).push({
          side,
          stepLabel: step.label,
          stepKind: seqEvents[i].kind,
          stats,
          ...(reason ? { bypassReason: reason } : {}),
        })
      }
    })

    return {
      showSequence, attackerMaxHp, defenderMaxHp, resolved, result, critResult, passiveSchedule,
      berryRowsByEventId, berrySummary: result.berrySummary, substituteRowsByEventId,
    }
  }, [
    events, passiveEffects,
    defenderBerryCfg, attackerBerryCfg,
    attackerStartHp, defenderStartHp,
    attacker, defender, field,
  ])
}
