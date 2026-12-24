import { cloneMoveInputs } from '@/domain/models/MoveInput'
import type { PokemonSnapshot, PokemonTabsSnapshot } from './types'

/**
 * もらいびの「ほのお威力アップ状態」。このフィールド導入（V3.22）以前に保存されたタブには無いため、
 * 欠落時は「特性がもらいびで条件トグル ON」から導出する（それ以外は false）
 */
function resolveSnapshotFlashFire(s: PokemonSnapshot): boolean {
  const stored = s.flashFireBoosted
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
    moves: [...s.moves],
    moveInputs: cloneMoveInputs(s.moveInputs),
    movePowers: [...s.movePowers],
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

export function clonePokemonTabsSnapshot(s: PokemonTabsSnapshot): PokemonTabsSnapshot {
  return {
    activeTabId: s.activeTabId,
    tabs: s.tabs.map(t => ({ id: t.id, snapshot: clonePokemonSnapshot(t.snapshot) })),
  }
}
