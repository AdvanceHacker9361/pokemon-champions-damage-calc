import { useAttackerStore, useDefenderStore } from '../pokemonStore'
import { useFieldStore } from '../fieldStore'
import { useProgressionStore, defaultBerryConfig } from '../progressionStore'
import { useAttackerTabsStore, useDefenderTabsStore } from '../pokemonTabsStore'
import { refreshDerivedFields } from '../resolveDerivedFields'
import type { PokemonSnapshot, PokemonTabsSnapshot, SessionSnapshot } from './types'
import { clonePokemonSnapshot, clonePokemonTabsSnapshot } from './clonePokemon'
import { cloneProgressionSnapshot } from './cloneProgression'
import { migrateProgressionSnapshot } from './migrate'
import { genId } from './genId'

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
      isAttackerTailwind: field.isAttackerTailwind,
      isDefenderTailwind: field.isDefenderTailwind,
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
 * スナップショットをライブストアへ復元。
 * setState はマージなのでアクション関数は保持される。
 * 永続化されたスナップショットは、保存後のデータ修正（種族値・タイプ・体重・メガ
 * 形態の追加/変更等）によって baseStats/types/weight/メガ関連が陳腐化している
 * 場合があるため、`refreshDerivedFields` でリポジトリから再解決してから適用する。
 */
export function restoreState(snap: SessionSnapshot): void {
  useAttackerStore.setState(refreshDerivedFields(clonePokemonSnapshot(snap.attacker)))
  useDefenderStore.setState(refreshDerivedFields(clonePokemonSnapshot(snap.defender)))
  useFieldStore.setState({ isAttackerTailwind: false, isDefenderTailwind: false, ...snap.field })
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
