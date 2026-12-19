import { MoveRepository } from '@/data/repositories/MoveRepository'
import type { Weather, TerrainField } from '@/domain/models/Pokemon'
import { useAttackerStore, useDefenderStore, type PokemonStore } from './pokemonStore'
import { useFieldStore } from './fieldStore'
import {
  useProgressionStore, defaultBerryConfig, normalizeBerryConfig, isKnownEventKind,
  type BerryConfig, type ProgressionEvent,
} from './progressionStore'
import { TURN_END_ORDER, type PassiveEffect } from '@/domain/models/PassiveEffect'
import { useAttackerTabsStore, useDefenderTabsStore } from './pokemonTabsStore'
import { refreshDerivedFields } from './resolveDerivedFields'

/** ポケモンストアのうちスナップショット対象となるデータフィールドのみ */
export type PokemonSnapshot = Pick<PokemonStore,
  | 'pokemonId' | 'pokemonName' | 'statNatures' | 'sp' | 'abilityName' | 'itemName'
  | 'isMega' | 'canMega' | 'availableMegas' | 'megaKey' | 'isBlade' | 'isMighty'
  | 'ranks' | 'status' | 'abilityActivated' | 'proteanType' | 'proteanStab'
  | 'moves' | 'movePowers' | 'supremeOverlordBoost' | 'focusEnergyActive' | 'chargeActive' | 'metronomeMultiplier'
  | 'grounded' | 'glaiveRushVulnerable' | 'battleBondTriggered' | 'battleBondApplied' | 'flashFireBoosted'
  | 'roostActive' | 'burnedUp' | 'doubleShocked'
  | 'baseStats' | 'types' | 'weight' | 'effectiveAbility'>

/** ポケモンタブ1件（片側の複数構成を保持するための単位） */
export interface PokemonTab {
  id: string
  snapshot: PokemonSnapshot
}

/** 片側のポケモンタブ全体のスナップショット */
export interface PokemonTabsSnapshot {
  tabs: PokemonTab[]
  activeTabId: string | null
}

/** タブ ID 生成（sessionStore と同一パターン） */
export function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export interface FieldSnapshot {
  weather: Weather
  terrain: TerrainField
  isReflect: boolean
  isLightScreen: boolean
  isAuroraVeil: boolean
  isTrickRoom: boolean
  isGravity: boolean
}

export interface ProgressionSnapshot {
  events: ProgressionEvent[]
  /**
   * 常時効果（V3.18.0）。この機能以前に永続化されたセッションとの後方互換のため optional。
   * 未定義のスナップショットは `migrateProgressionSnapshot` が旧フィールドから生成する。
   */
  passiveEffects?: PassiveEffect[]
  /**
   * @deprecated 旧背景効果（V3.18.0 で常時効果へ移行）。
   * 復元時の移行入力としてのみ読む。新規スナップショットには書き出さない。
   */
  constDmg?: number
  /** @deprecated 旧背景効果。復元時の移行入力としてのみ読む */
  constRec?: number
  /** @deprecated 旧・防御側専用きのみ（V3.18.1 で両側 BerryConfig へ移行）。移行入力としてのみ読む */
  constRecBerry?: number
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  constRecBerryThresholdPct?: number
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  berryCudChew?: boolean
  /** @deprecated 旧・防御側専用きのみ。移行入力としてのみ読む */
  berryHarvestChance?: number
  /**
   * きのみ設定（V3.18.1）。この機能以前に永続化されたセッションとの後方互換のため optional。
   * 未定義のスナップショットは `migrateProgressionSnapshot` が旧フィールドから生成する。
   */
  defenderBerry?: BerryConfig
  attackerBerry?: BerryConfig
  /** @deprecated 旧背景効果。復元時の移行入力としてのみ読む */
  poisonTurns?: number
  attackerStartHp: number | null
  defenderStartHp: number | null
}

export interface SessionSnapshot {
  attacker: PokemonSnapshot
  defender: PokemonSnapshot
  field: FieldSnapshot
  progression: ProgressionSnapshot
  /**
   * 攻撃側ポケモンタブ一覧（V3.15）。
   * この機能以前に永続化されたセッションとの後方互換のため optional。
   */
  attackerTabs?: PokemonTabsSnapshot
  /**
   * 防御側ポケモンタブ一覧。
   * 防御側タブ導入以前に永続化されたセッションとの後方互換のため optional。
   */
  defenderTabs?: PokemonTabsSnapshot
}

/**
 * もらいびの「ほのお威力アップ状態」。このフィールド導入（V3.22）以前に保存されたタブには無いため、
 * 欠落時は「特性がもらいびで条件トグル ON」から導出する（それ以外は false）
 */
function resolveSnapshotFlashFire(s: PokemonSnapshot): boolean {
  const stored = (s as { flashFireBoosted?: unknown }).flashFireBoosted
  if (typeof stored === 'boolean') return stored
  return s.effectiveAbility === 'もらいび' && s.abilityActivated === true
}

export function clonePokemonSnapshot(s: PokemonSnapshot): PokemonSnapshot {
  return {
    pokemonId: s.pokemonId,
    pokemonName: s.pokemonName,
    statNatures: { ...s.statNatures },
    sp: { ...s.sp },
    abilityName: s.abilityName,
    itemName: s.itemName,
    isMega: s.isMega,
    canMega: s.canMega,
    availableMegas: [...s.availableMegas],
    megaKey: s.megaKey,
    isBlade: s.isBlade,
    isMighty: s.isMighty,
    ranks: { ...s.ranks },
    status: s.status,
    abilityActivated: s.abilityActivated,
    proteanType: s.proteanType,
    proteanStab: s.proteanStab,
    moves: [...s.moves] as PokemonSnapshot['moves'],
    movePowers: [...s.movePowers] as PokemonSnapshot['movePowers'],
    supremeOverlordBoost: s.supremeOverlordBoost,
    focusEnergyActive: s.focusEnergyActive,
    chargeActive: s.chargeActive,
    metronomeMultiplier: s.metronomeMultiplier,
    grounded: s.grounded,
    glaiveRushVulnerable: s.glaiveRushVulnerable,
    // 旧スナップショットには無いフィールド（未設定は false）
    roostActive: s.roostActive === true,
    burnedUp: s.burnedUp === true,
    doubleShocked: s.doubleShocked === true,
    // 旧スナップショット（フィールドなし）は未発動として復元する
    battleBondTriggered: s.battleBondTriggered === true,
    battleBondApplied: {
      atk: s.battleBondApplied?.atk ?? 0,
      spa: s.battleBondApplied?.spa ?? 0,
      spe: s.battleBondApplied?.spe ?? 0,
    },
    flashFireBoosted: resolveSnapshotFlashFire(s),
    baseStats: { ...s.baseStats },
    types: [...s.types],
    weight: s.weight,
    effectiveAbility: s.effectiveAbility,
  }
}

function clonePerHit(arr: number[][] | undefined): number[][] | undefined {
  return arr ? arr.map(h => [...h]) : undefined
}

function cloneProgressionEvent(ev: ProgressionEvent): ProgressionEvent {
  if (ev.kind === 'substitute') {
    // 不正な side は防御側として復元する
    return { ...ev, side: ev.side === 'attacker' ? 'attacker' : 'defender' }
  }
  if (ev.kind === 'rearmBerry') {
    // 旧データ（side フィールドを持たない永続化）は防御側として復元する
    const legacySide = (ev as { side?: 'attacker' | 'defender' }).side
    return { ...ev, side: legacySide ?? 'defender' }
  }
  if (ev.kind === 'attack') {
    return {
      ...ev,
      rolls: [...ev.rolls],
      rawRolls: [...ev.rawRolls],
      critRolls: [...ev.critRolls],
      rawCritRolls: [...ev.rawCritRolls],
      pbParentRolls: ev.pbParentRolls ? [...ev.pbParentRolls] : undefined,
      pbParentCritRolls: ev.pbParentCritRolls ? [...ev.pbParentCritRolls] : undefined,
      pbParentRawRolls: ev.pbParentRawRolls ? [...ev.pbParentRawRolls] : undefined,
      pbParentRawCritRolls: ev.pbParentRawCritRolls ? [...ev.pbParentRawCritRolls] : undefined,
      pbChildRolls: ev.pbChildRolls ? [...ev.pbChildRolls] : undefined,
      pbChildCritRolls: ev.pbChildCritRolls ? [...ev.pbChildCritRolls] : undefined,
      variableHitDist: ev.variableHitDist ? ev.variableHitDist.map(d => ({ ...d })) : undefined,
      perHitRolls: clonePerHit(ev.perHitRolls),
      perHitRawRolls: clonePerHit(ev.perHitRawRolls),
      perHitCritRolls: clonePerHit(ev.perHitCritRolls),
      perHitRawCritRolls: clonePerHit(ev.perHitRawCritRolls),
    }
  }
  return { ...ev }
}

function clonePassiveEffect(e: PassiveEffect): PassiveEffect {
  return { ...e, amount: { ...e.amount } }
}

function cloneProgressionSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  return {
    // 未知の種別（新しい版で保存されたデータ等）は描画・計算で扱えないため取り除く
    events: p.events.filter(ev => isKnownEventKind((ev as { kind?: unknown }).kind)).map(cloneProgressionEvent),
    passiveEffects: p.passiveEffects ? p.passiveEffects.map(clonePassiveEffect) : undefined,
    // 旧フィールドは移行入力としてのみ引き継ぐ（存在するときだけ複製する）
    ...(p.constDmg !== undefined ? { constDmg: p.constDmg } : {}),
    ...(p.constRec !== undefined ? { constRec: p.constRec } : {}),
    ...(p.poisonTurns !== undefined ? { poisonTurns: p.poisonTurns } : {}),
    // 旧きのみフィールドも移行入力としてのみ引き継ぐ
    ...(p.constRecBerry !== undefined ? { constRecBerry: p.constRecBerry } : {}),
    ...(p.constRecBerryThresholdPct !== undefined ? { constRecBerryThresholdPct: p.constRecBerryThresholdPct } : {}),
    ...(p.berryCudChew !== undefined ? { berryCudChew: p.berryCudChew } : {}),
    ...(p.berryHarvestChance !== undefined ? { berryHarvestChance: p.berryHarvestChance } : {}),
    defenderBerry: p.defenderBerry ? { ...p.defenderBerry } : undefined,
    attackerBerry: p.attackerBerry ? { ...p.attackerBerry } : undefined,
    attackerStartHp: p.attackerStartHp,
    defenderStartHp: p.defenderStartHp,
  }
}

function clonePokemonTabsSnapshot(s: PokemonTabsSnapshot): PokemonTabsSnapshot {
  return {
    activeTabId: s.activeTabId,
    tabs: s.tabs.map(t => ({ id: t.id, snapshot: clonePokemonSnapshot(t.snapshot) })),
  }
}

/**
 * 片側のタブストアの現在状態を取得。
 * アクティブタブの内容は（タブ切替を挟まない直近のライブ編集を反映するため）
 * 保存済みスナップショットではなく対応するライブポケモンストアから取得する。
 */
function capturePokemonTabs(
  tabsStore: typeof useAttackerTabsStore,
  pokemonStore: typeof useAttackerStore
): PokemonTabsSnapshot {
  const { tabs, activeTabId } = tabsStore.getState()
  return {
    activeTabId,
    tabs: tabs.map(t =>
      t.id === activeTabId
        ? { id: t.id, snapshot: clonePokemonSnapshot(pokemonStore.getState()) }
        : { id: t.id, snapshot: clonePokemonSnapshot(t.snapshot) }
    ),
  }
}

/**
 * タブスナップショットを復元。無い（旧永続化）場合はライブ内容から単一タブを生成。
 * 復元する各タブのスナップショットには `refreshDerivedFields` を適用する
 * （永続化されたタブは、保存後のデータ更新で baseStats/types/weight/メガ関連が
 * 陳腐化している可能性があるため）。
 */
function restorePokemonTabs(
  tabsStore: typeof useAttackerTabsStore,
  tabsSnap: PokemonTabsSnapshot | undefined,
  fallback: PokemonSnapshot
): void {
  if (tabsSnap && tabsSnap.tabs.length >= 1) {
    const cloned = clonePokemonTabsSnapshot(tabsSnap)
    tabsStore.setState({
      activeTabId: cloned.activeTabId,
      tabs: cloned.tabs.map(t => ({ id: t.id, snapshot: refreshDerivedFields(t.snapshot) })),
    })
    return
  }
  const id = genId()
  tabsStore.setState({
    tabs: [{ id, snapshot: refreshDerivedFields(clonePokemonSnapshot(fallback)) }],
    activeTabId: id,
  })
}

/** SessionSnapshot 全体の深いコピー */
export function cloneSnapshot(snap: SessionSnapshot): SessionSnapshot {
  return {
    attacker: clonePokemonSnapshot(snap.attacker),
    defender: clonePokemonSnapshot(snap.defender),
    field: { ...snap.field },
    progression: cloneProgressionSnapshot(snap.progression),
    attackerTabs: snap.attackerTabs ? clonePokemonTabsSnapshot(snap.attackerTabs) : undefined,
    defenderTabs: snap.defenderTabs ? clonePokemonTabsSnapshot(snap.defenderTabs) : undefined,
  }
}

/** 現在のライブストアからスナップショットを取得（参照は複製） */
export function snapshotLiveState(): SessionSnapshot {
  const field = useFieldStore.getState()
  const prog = useProgressionStore.getState()
  return {
    attacker: clonePokemonSnapshot(useAttackerStore.getState()),
    defender: clonePokemonSnapshot(useDefenderStore.getState()),
    field: {
      weather: field.weather,
      terrain: field.terrain,
      isReflect: field.isReflect,
      isLightScreen: field.isLightScreen,
      isAuroraVeil: field.isAuroraVeil,
      isTrickRoom: field.isTrickRoom,
      isGravity: field.isGravity,
    },
    progression: cloneProgressionSnapshot({
      events: prog.events,
      passiveEffects: prog.passiveEffects,
      defenderBerry: prog.defenderBerry,
      attackerBerry: prog.attackerBerry,
      attackerStartHp: prog.attackerStartHp,
      defenderStartHp: prog.defenderStartHp,
    }),
    attackerTabs: capturePokemonTabs(useAttackerTabsStore, useAttackerStore),
    defenderTabs: capturePokemonTabs(useDefenderTabsStore, useDefenderStore),
  }
}

/**
 * 旧 +加算 では固定連続技だけが1発のロールを保存し、usages に総ヒット数を入れていた。
 * 旧ラベルと技データで識別でき、使用回数に割り切れるものだけ復元する。
 * ばけのかわ等の合算済みデータ・手動の端数は推測で書き換えない。
 */
function migrateFixedHits(ev: ProgressionEvent): ProgressionEvent {
  if (ev.kind !== 'attack' || !ev.moveName || ev.perHitRolls || ev.variableHitDist ||
      ev.pbChildRolls || ev.firstHitFixedDamage || ev.firstHitNullified) return ev
  const suffix = ` の ${ev.moveName}`
  if (!ev.label.endsWith(suffix) && !ev.label.endsWith(suffix + '(急所)')) return ev
  const multi = MoveRepository.findByName(ev.moveName)?.multiHit
  if (multi?.type !== 'fixed' || multi.count < 2 || ev.usages < multi.count || ev.usages % multi.count !== 0) return ev

  const count = multi.count
  const hits = (first: number[], raw: number[]) =>
    Array.from({ length: count }, (_, i) => [...(i === 0 ? first : raw)])
  const total = (first: number[], raw: number[]) => first.map((v, i) => v + raw[i] * (count - 1))
  const rolls = total(ev.rolls, ev.rawRolls)
  const rawRolls = total(ev.rawRolls, ev.rawRolls)
  const critRolls = total(ev.critRolls, ev.rawCritRolls)
  const rawCritRolls = total(ev.rawCritRolls, ev.rawCritRolls)
  return {
    ...ev,
    label: `${ev.label}(${count}発)`, usages: ev.usages / count,
    perHitRolls: hits(ev.rolls, ev.rawRolls), perHitRawRolls: hits(ev.rawRolls, ev.rawRolls),
    perHitCritRolls: hits(ev.critRolls, ev.rawCritRolls), perHitRawCritRolls: hits(ev.rawCritRolls, ev.rawCritRolls),
    rolls, rawRolls, critRolls, rawCritRolls,
    minDmg: rolls[0], maxDmg: rolls[rolls.length - 1],
    rawMin: rawRolls[0], rawMax: rawRolls[rawRolls.length - 1],
    critMin: critRolls[0], critMax: critRolls[critRolls.length - 1],
    rawCritMin: rawCritRolls[0], rawCritMax: rawCritRolls[rawCritRolls.length - 1],
  }
}

/**
 * 旧フィールド（constDmg / constRec / poisonTurns / leechSeed イベント）から
 * 常時効果（passiveEffects）を生成する移行処理（V3.18.0）。
 *
 * `passiveEffects` が定義済みなら常時効果の移行のみ省略し、固定連続技ときのみは独立に移行する。
 * 移行後は旧数値フィールドを 0 にし、旧 `leechSeed` イベントは時系列から取り除く。
 */
export function migrateProgressionSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  // きのみの移行は常時効果の移行と独立（V3.18.0 期のスナップショットは
  // passiveEffects を持ちつつ旧きのみフィールドだけを持つため）
  const events = p.events.map(migrateFixedHits)
  const berryMigrated = migrateBerrySnapshot(events.some((e, i) => e !== p.events[i]) ? { ...p, events } : p)
  if (berryMigrated.passiveEffects !== undefined) return berryMigrated
  return migratePassiveSnapshot(berryMigrated)
}

/**
 * 旧・防御側専用きのみフィールド（constRecBerry ほか）から
 * 両側の `BerryConfig` を生成する移行処理（V3.18.1）。冪等。
 */
function migrateBerrySnapshot(p: ProgressionSnapshot): ProgressionSnapshot {
  if (p.defenderBerry !== undefined && p.attackerBerry !== undefined) return p
  const defenderBerry = p.defenderBerry ?? normalizeBerryConfig({
    amount: p.constRecBerry ?? 0,
    thresholdPct: p.constRecBerryThresholdPct ?? 50,
    cudChew: p.berryCudChew ?? false,
    harvestChance: p.berryHarvestChance ?? 0,
  })
  return {
    ...p,
    defenderBerry,
    attackerBerry: p.attackerBerry ?? defaultBerryConfig(),
    constRecBerry: 0,
    constRecBerryThresholdPct: 50,
    berryCudChew: false,
    berryHarvestChance: 0,
  }
}

function migratePassiveSnapshot(p: ProgressionSnapshot): ProgressionSnapshot {

  const passiveEffects: PassiveEffect[] = []
  if ((p.constDmg ?? 0) > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'damage',
      amount: { type: 'fixed', value: p.constDmg as number },
      timing: 'start', count: 1, startTurn: 1,
      order: TURN_END_ORDER.custom, label: '定数ダメ（移行）',
    })
  }
  if ((p.constRec ?? 0) > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'recover',
      amount: { type: 'fixed', value: p.constRec as number },
      timing: 'turnEnd', count: 'all', startTurn: 1,
      order: TURN_END_ORDER.itemHeal, label: '定数回復（移行）',
    })
  }
  if ((p.poisonTurns ?? 0) > 0) {
    passiveEffects.push({
      id: genId(), side: 'defender', kind: 'damage',
      amount: { type: 'toxic' },
      timing: 'turnEnd', count: p.poisonTurns as number, startTurn: 1,
      order: TURN_END_ORDER.poison, presetKey: 'toxic', label: 'もうどく（移行）',
    })
  }

  const events: ProgressionEvent[] = []
  for (const ev of p.events) {
    if (ev.kind !== 'leechSeed') {
      events.push(ev)
      continue
    }
    passiveEffects.push({
      id: genId(),
      // direction は植え主の側。常時効果の side は被ダメ側
      side: ev.direction === 'fromAttacker' ? 'defender' : 'attacker',
      kind: 'leechSeed',
      amount: { type: 'ratio', num: 1, den: 8, rounding: 'floor' },
      timing: 'turnEnd', count: 1, startTurn: 1,
      order: TURN_END_ORDER.leechSeed, presetKey: 'leechSeed', label: 'やどりぎ（移行）',
    })
  }

  return { ...p, events, passiveEffects, constDmg: 0, constRec: 0, poisonTurns: 0 }
}

/**
 * スナップショットをライブストアへ復元。
 * setState はマージなのでアクション関数は保持される。
 * 永続化されたスナップショットは、保存後のデータ修正（種族値・タイプ・体重・メガ
 * 形態の追加/変更等）によって baseStats/types/weight/メガ関連が陳腐化している
 * 場合があるため、`refreshDerivedFields` でリポジトリから再解決してから適用する。
 */
export function restoreState(snap: SessionSnapshot): void {
  useAttackerStore.setState(refreshDerivedFields(clonePokemonSnapshot(snap.attacker)))
  useDefenderStore.setState(refreshDerivedFields(clonePokemonSnapshot(snap.defender)))
  useFieldStore.setState({ ...snap.field })
  const progression = migrateProgressionSnapshot(cloneProgressionSnapshot(snap.progression))
  // 旧フィールド（constDmg / constRec / poisonTurns）はライブストアに存在しないため明示的に取捨する
  useProgressionStore.setState({
    events: progression.events,
    passiveEffects: progression.passiveEffects ?? [],
    defenderBerry: progression.defenderBerry ?? defaultBerryConfig(),
    attackerBerry: progression.attackerBerry ?? defaultBerryConfig(),
    attackerStartHp: progression.attackerStartHp,
    defenderStartHp: progression.defenderStartHp,
  })

  // 各側のタブを復元。該当フィールドが無い（その機能以前の永続化）場合は、
  // ライブ内容（= snap.attacker / snap.defender）から単一タブを新規生成する。
  restorePokemonTabs(useAttackerTabsStore, snap.attackerTabs, snap.attacker)
  restorePokemonTabs(useDefenderTabsStore, snap.defenderTabs, snap.defender)
}
