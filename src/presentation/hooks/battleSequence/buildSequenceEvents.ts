import { prepareMoveForCalculation } from '@/application/usecases/CalculateDamageUseCase'
import type { PokemonStore } from '@/presentation/store/pokemonStore'
import type { ProgressionEvent } from '@/presentation/store/progressionStore'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import type { SeqEvent } from '@/domain/calculators/BattleSequenceCalc'
import { resolveSubstituteBypass } from '@/domain/calculators/SubstituteBypass'
import { recoilRateForMove } from '@/domain/calculators/RecoilCalc'
import { resolveGlaiveRushDoubling, glaiveRushScaleOf } from '@/domain/calculators/GlaiveRushState'
import {
  autoItemToSeqEvent,
  autoItemLabel,
  turnEndItemsAfter,
  type AutoEventItem,
  type PassiveSchedule,
} from '@/domain/calculators/PassiveEffectExpansion'
import { resolveReflectSources, computeTurnRanges } from '@/domain/models/PassiveEffect'
import { expandAttackEvent, resolveAttackBypassesSubstitute } from '@/presentation/hooks/expandAttackEvent'
import { BERRY_ROWS_START_KEY, BERRY_ROWS_TRAILING_KEY, type ResolvedEvent } from './types'
import {
  toBattleState, toBaseBattleState, toMegaBattleState, afterTypeLossMove,
} from './battleStates'
import { computeIncomingRolls, type IncomingRollsInput } from './incomingRolls'
import { buildAutoProgressionEvent } from './autoEvents'
import { attackerBypassAbilityName } from './ghostRows'

export interface BuildSequenceInput {
  events: ProgressionEvent[]
  attacker: PokemonStore
  defender: PokemonStore
  field: IncomingRollsInput['field']
  passiveSchedule: PassiveSchedule
  attackerMaxHp: number
  defenderMaxHp: number
}

export interface BuiltSequence {
  /** 通常パスの SeqEvent 列 */
  seqEvents: SeqEvent[]
  /** 急所込みパスの SeqEvent 列（与ダメ以外は通常パスと同一参照） */
  critSeqEvents: SeqEvent[]
  labels: string[]
  /** 各 SeqEvent ステップが属する progression event の id（きのみ行の配置先） */
  stepEventIds: string[]
  /** ステップ添字 → そのステップの攻撃のみがわり貫通理由（貫通する攻撃のみ） */
  stepBypassReasons: Map<number, string>
  resolved: ResolvedEvent[]
}

/**
 * progression events を SeqEvent 列へ変換する（React 非依存）。
 * 順序: start 自動項目 → 各イベント（attack は usage ごとに 展開 → 攻撃側 perAttack → ターン末、
 * それ以外はイベント直後に 防御側 perAttack → ターン末）→ 末尾（trailing）自動項目。
 */
export function buildSequenceEvents(input: BuildSequenceInput): BuiltSequence {
  const { events, attacker, defender, field: battleField, passiveSchedule, attackerMaxHp, defenderMaxHp } = input

  const sources = resolveReflectSources(events)
  const tracked = new Set([...sources.values()].map(s => s.id))
  const categories = new Map<string, string>()
  const attackerHasMegaEvent = events.some(ev => ev.kind === 'megaEvolve' && ev.side === 'attacker')
  const defenderHasMegaEvent = events.some(ev => ev.kind === 'megaEvolve' && ev.side === 'defender')
  let seqAttacker = attackerHasMegaEvent ? toBaseBattleState(attacker) : toBattleState(attacker)
  let seqDefender = defenderHasMegaEvent ? toBaseBattleState(defender) : toBattleState(defender)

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
  const stepEventIds: string[] = []
  const stepBypassReasons = new Map<number, string>()
  let currentOwner = BERRY_ROWS_START_KEY
  const resolved: ResolvedEvent[] = []

  /** 与ダメ以外のイベントは通常パス・急所込みパスで完全に同一（同一参照を両パスへ） */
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
      pushSeq(autoItemToSeqEvent(item), label)
      // resolved 行は既存の描画（SequenceResultPanel / ステップ表）と同じ形を保つため
      // 合成 ProgressionEvent（id は auto: プレフィックス）を持たせる
      resolved.push({ event: buildAutoProgressionEvent(item, seq, i), label, auto: true, turn: item.turn })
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
        if (move) categories.set(ev.id, move.special === 'shell-side-arm' && ev.contact ? '物理' : move.category)
        const drainRate = move?.drain
        const drainBoosted = seqAttacker.itemName === 'おおきなねっこ'
        const recoilRate = recoilRateForMove(move, seqAttacker.abilityName)
        const drainTag = drainRate ? `（吸収${Math.round(drainRate * 100)}%）` : ''
        const recoilTag = recoilRate ? `（反動${Math.round(recoilRate * 100)}%）` : ''
        const critTag = ev.isForcedCrit ? '（急所）' : ''
        const glaive = glaiveRushScaleOf(glaiveScales, ev.id)
        const glaiveTag = !ev.damageRule && glaive.doubled ? '（被ダメ2倍）' : ''
        // usages 展開（マルチスケイル/半減実: 全体の1発目のみ rolls、以降 rawRolls）。
        // 攻撃側HPを実HPで追跡するモードなので吸収・反動も SeqEvent に載せる。
        // みがわり貫通: 加算時に保存した判定（旧データは技の音技フラグ）
        const bypassSubstitute = !ev.damageRule && resolveAttackBypassesSubstitute(ev)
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
          glaiveRushDoubled: !ev.damageRule && glaive.doubled, rule: ev.damageRule,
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
        const rolls = computeIncomingRolls({
          moveName: ev.moveName, crit: ev.crit, glaiveRushVulnerable: incomingDoubled,
          seqAttacker, seqDefender,
          defenderMoveInputs: defender.moveInputs, defenderMoves: defender.moves, defenderMovePowers: defender.movePowers,
          field: battleField,
        })
        if (!rolls) {
          resolved.push({ event: ev, label: `攻撃側被ダメ ${ev.moveName}`, error: '計算できませんでした' })
          break
        }
        const move = MoveRepository.findByName(ev.moveName)
        if (move) categories.set(ev.id, prepareMoveForCalculation(move, seqDefender, seqAttacker).category)
        const drain = move?.drain
        const drainBoosted = seqDefender.itemName === 'おおきなねっこ'
        const recoil = recoilRateForMove(move, seqDefender.abilityName)
        const drainTag = drain ? `（防御側吸収${Math.round(drain * 100)}%${drainBoosted ? '・おおきなねっこ' : ''}）` : ''
        const recoilTag = recoil ? `（防御側反動${Math.round(recoil * 100)}%）` : ''
        const glaiveTag = !rolls.damageRule && !rolls.blocked && incomingDoubled ? '（被ダメ2倍）' : ''
        const minHits = rolls.hitCountDist?.[0].hits ?? rolls.hits?.length
        const hitTag = rolls.hits
          ? `（${minHits === rolls.hits.length ? '' : minHits + '〜'}${rolls.hits.length}発）` : ''
        const label = `攻撃側被ダメ ${ev.moveName}${hitTag}${ev.crit && !rolls.damageRule && !rolls.blocked ? '（急所）' : ''}${glaiveTag}${drainTag}${recoilTag}`
        // みがわり貫通: その時点（メガシンカ前後）の防御側の実効特性と技で判定
        const bypass = move && !rolls.damageRule
          ? resolveSubstituteBypass({ attackerAbility: seqDefender.abilityName, move })
          : { bypass: false, reason: null }
        if (bypass.bypass) {
          stepBypassReasons.set(seqEvents.length, bypass.reason === 'sound' ? '音技' : seqDefender.abilityName)
        }
        pushSeq({
          kind: 'incoming', ...rolls, ...(rolls.damageRule && { receivedDamage: ev.receivedDamage }), drain, drainBoosted, recoil,
          ...(bypass.bypass ? { bypassSubstitute: true } : {}),
        }, label)
        resolved.push({
          event: ev, label, glaiveRushDoubled: !rolls.damageRule && !rolls.blocked && incomingDoubled,
          rule: rolls.damageRule, ruleText: rolls.blocked,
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

  // 反射元は最後の使用だけを記録し、通常・急所込みの両分布で同じ対応を使う。
  for (const row of resolved) {
    const ev = row.event
    if (ev.kind !== 'attack' && ev.kind !== 'incoming') continue
    const rule = row.rule
    const source = sources.get(ev.id)
    const category = source && categories.get(source.id)
    let invalid = false
    if (rule?.type === 'reflect' && ev.receivedDamage == null) {
      if (!source || !category) {
        row.ruleHint = '直前に受けたダメージがありません'
        row.missingSource = true
        invalid = true
      } else if (rule.accepts !== 'any' && rule.accepts !== category) {
        row.ruleHint = source.moveName + 'は' + category + '技のため反射できません'
        invalid = true
      } else {
        row.ruleHint = '受けたダメージ: 自動（#' + (events.findIndex(e => e.id === source.id) + 1) + ' ' + source.moveName + '）'
      }
    }
    if (!tracked.has(ev.id) && !invalid) continue
    const i = stepEventIds.lastIndexOf(ev.id)
    for (const hit of [seqEvents[i], critSeqEvents[i]]) {
      if (!hit || (hit.kind !== 'attack' && hit.kind !== 'incoming' && hit.kind !== 'multiHit')) continue
      if (tracked.has(ev.id)) hit.trackDamage = true
      if (invalid && hit.kind !== 'multiHit') hit.receivedDamage = 0
    }
  }

  return { seqEvents, critSeqEvents, labels, stepEventIds, stepBypassReasons, resolved }
}
