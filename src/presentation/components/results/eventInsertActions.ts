import type { EventKind } from '@/presentation/store/progressionStore'

/**
 * イベント挿入メニューの単一情報源（V3.18.0 / V5.0.0 で3カテゴリ化）。
 *
 * 「イベント時系列」へ新しいイベントを差し込むための全14アクションを1か所で定義する。
 * - クイック追加バー: 頻出4件を直接ボタン、残りは「＋その他」ポップオーバーで末尾追加
 * - 各行の「＋」ボタン: `<EventInsertPopover>` でそのイベント直後へ挿入
 * 両者は同じ `key` を `onSelect` に渡すだけで、実際のディスパッチ（addAfter/addSetupTurn/
 * addMegaEvolve への振り分け）は呼び出し側（DamageProgressionPanel）が1か所で担う。
 */

export type InsertEventGroup = 'hp' | 'turn' | 'mega'

export const INSERT_EVENT_GROUP_LABELS: Record<InsertEventGroup, string> = {
  hp: 'HP変動・反撃',
  turn: 'ターン・身代わり・痛み分け',
  mega: 'メガシンカ・きのみ',
}

/**
 * メニューの出し分けに使う現在の状態。
 * きのみ設定フラグは省略可（未指定 = 設定済みとして扱い、リサイクルをプライマリに出す）。
 */
export interface InsertEventCtx {
  attackerCanMega: boolean
  defenderCanMega: boolean
  hasAttackerBerry?: boolean
  hasDefenderBerry?: boolean
}

/** 実際にディスパッチする際に必要な最小情報。呼び出し側の switch で分岐する。 */
export type InsertEventDispatch =
  | { type: 'event'; kind: EventKind }
  | { type: 'setupTurn'; side: 'attacker' | 'defender' }
  | { type: 'megaEvolve'; side: 'attacker' | 'defender' }
  | { type: 'rearmBerry'; side: 'attacker' | 'defender' }
  | { type: 'substitute'; side: 'attacker' | 'defender' }

export interface InsertEventActionDef {
  key: string
  label: string
  group: InsertEventGroup
  tone: 'accent' | 'warning' | 'success'
  dispatch: InsertEventDispatch
  title?: string
  /** true = このコンテキストでは選べない（メニューには出さない） */
  disabled: (ctx: InsertEventCtx) => boolean
  /** true = 前提条件（きのみ設定など）が未設定。「条件未設定の項目」へ折りたたんで残す */
  deferred?: (ctx: InsertEventCtx) => boolean
}

const NEVER_DISABLED = () => false

export const INSERT_EVENT_ACTIONS: InsertEventActionDef[] = [
  {
    key: 'incoming',
    label: '＋攻撃側被ダメ',
    group: 'hp',
    tone: 'warning',
    dispatch: { type: 'event', kind: 'incoming' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'defenderConst',
    label: '＋防御側ダメ',
    group: 'hp',
    tone: 'warning',
    dispatch: { type: 'event', kind: 'defenderConst' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'defenderRecover',
    label: '＋防御側回復',
    group: 'hp',
    tone: 'success',
    dispatch: { type: 'event', kind: 'defenderRecover' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'attackerConst',
    label: '＋攻撃側ダメ',
    group: 'hp',
    tone: 'warning',
    dispatch: { type: 'event', kind: 'attackerConst' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'attackerRecover',
    label: '＋攻撃側回復',
    group: 'hp',
    tone: 'success',
    dispatch: { type: 'event', kind: 'attackerRecover' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'painSplit',
    label: '＋痛み分け',
    group: 'turn',
    tone: 'accent',
    dispatch: { type: 'event', kind: 'painSplit' },
    disabled: NEVER_DISABLED,
  },
  {
    key: 'setupTurn-attacker',
    label: '＋攻撃側補助',
    group: 'turn',
    tone: 'accent',
    dispatch: { type: 'setupTurn', side: 'attacker' },
    title: '攻撃側が積み技などの補助技を使うターンを時系列に追加',
    disabled: NEVER_DISABLED,
  },
  {
    key: 'setupTurn-defender',
    label: '＋防御側補助',
    group: 'turn',
    tone: 'accent',
    dispatch: { type: 'setupTurn', side: 'defender' },
    title: '防御側が積み技などの補助技を使うターンを時系列に追加',
    disabled: NEVER_DISABLED,
  },
  {
    key: 'substitute-defender',
    label: '＋みがわり（防御側）',
    group: 'turn',
    tone: 'accent',
    dispatch: { type: 'substitute', side: 'defender' },
    title: '防御側がみがわりを使う（最大HPの1/4を払い同HPの身代わりを作る。HP≤1/4・既に身代わりありは失敗）',
    disabled: NEVER_DISABLED,
  },
  {
    key: 'substitute-attacker',
    label: '＋みがわり（攻撃側）',
    group: 'turn',
    tone: 'accent',
    dispatch: { type: 'substitute', side: 'attacker' },
    title: '攻撃側がみがわりを使う（最大HPの1/4を払い同HPの身代わりを作る。HP≤1/4・既に身代わりありは失敗）',
    disabled: NEVER_DISABLED,
  },
  {
    key: 'megaEvolve-attacker',
    label: '＋攻撃側メガ',
    group: 'mega',
    tone: 'accent',
    dispatch: { type: 'megaEvolve', side: 'attacker' },
    title: 'この時点以降、攻撃側をメガシンカ後のステータス・特性として扱います',
    disabled: ctx => !ctx.attackerCanMega,
  },
  {
    key: 'megaEvolve-defender',
    label: '＋防御側メガ',
    group: 'mega',
    tone: 'accent',
    dispatch: { type: 'megaEvolve', side: 'defender' },
    title: 'この時点以降、防御側をメガシンカ後のステータス・特性として扱います',
    disabled: ctx => !ctx.defenderCanMega,
  },
  {
    key: 'rearmBerry-attacker',
    label: '＋リサイクル（攻）',
    group: 'mega',
    tone: 'success',
    dispatch: { type: 'rearmBerry', side: 'attacker' },
    title: '攻撃側の消費済みきのみを再装填し、直後のHP減少で再び発動できるようにする',
    disabled: NEVER_DISABLED,
    deferred: ctx => ctx.hasAttackerBerry === false,
  },
  {
    key: 'rearmBerry-defender',
    label: '＋リサイクル（防）',
    group: 'mega',
    tone: 'success',
    dispatch: { type: 'rearmBerry', side: 'defender' },
    title: '防御側の消費済みきのみを再装填し、直後の与ダメで再びきのみが発動できるようにする',
    disabled: NEVER_DISABLED,
    deferred: ctx => ctx.hasDefenderBerry === false,
  },
]

export const INSERT_EVENT_GROUPS: InsertEventGroup[] = ['hp', 'turn', 'mega']

export function findInsertEventAction(key: string): InsertEventActionDef | undefined {
  return INSERT_EVENT_ACTIONS.find(a => a.key === key)
}

export interface PartitionedInsertActions {
  /** グループ別に整理した、そのまま選べる項目（メガ不可の項目は含まない） */
  primary: { group: InsertEventGroup; actions: InsertEventActionDef[] }[]
  /** 前提条件が未設定の項目（折りたたみ内に残し、選択自体はできる） */
  deferred: InsertEventActionDef[]
}

/**
 * ctx に応じてメニュー項目を振り分ける。
 * - `disabled(ctx)` が true（メガ不可）→ 非表示
 * - `deferred(ctx)` が true（きのみ未設定のリサイクル）→ deferred
 * - それ以外 → primary（空のグループは含めない）
 */
export function partitionInsertActions(ctx: InsertEventCtx): PartitionedInsertActions {
  const visible = INSERT_EVENT_ACTIONS.filter(a => !a.disabled(ctx))
  const deferred = visible.filter(a => a.deferred?.(ctx))
  const primary = INSERT_EVENT_GROUPS
    .map(group => ({
      group,
      actions: visible.filter(a => a.group === group && !a.deferred?.(ctx)),
    }))
    .filter(g => g.actions.length > 0)
  return { primary, deferred }
}

/** クイック追加バーに直接並べる頻出アクション（key → ボタン表記） */
export const QUICK_ADD_ACTIONS: { key: string; label: string; title: string }[] = [
  { key: 'incoming', label: '＋被ダメ', title: '防御側の技による被ダメ（反撃）を末尾に追加' },
  { key: 'defenderRecover', label: '＋防御側回復', title: '防御側のHP回復を末尾に追加' },
  { key: 'defenderConst', label: '＋定数ダメ', title: '防御側への定数ダメージを末尾に追加' },
  { key: 'setupTurn-attacker', label: '＋様子見/積み', title: '攻撃側が積み技・様子見をするターンを末尾に追加' },
]
