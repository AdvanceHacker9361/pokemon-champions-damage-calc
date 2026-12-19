/**
 * セッションスナップショット（タブ切替・永続化用）。
 * 実装は session/ 配下へ分割: types（型）/ clone*（深いコピー）/ migrate（旧形式移行）/ liveState（取得・復元）。
 * 既存の import 元との互換のため、ここから従来の export をすべて再公開する。
 */
export type {
  PokemonSnapshot, PokemonTab, PokemonTabsSnapshot, FieldSnapshot,
  ProgressionSnapshot, SessionSnapshot,
} from './session/types'
export { genId } from './session/genId'
export { clonePokemonSnapshot } from './session/clonePokemon'
export { cloneSnapshot } from './session/cloneSnapshot'
export { migrateProgressionSnapshot } from './session/migrate'
export { snapshotLiveState, restoreState } from './session/liveState'
