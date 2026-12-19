import { useState } from 'react'
import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { useStatCalc } from '@/presentation/hooks/useStatCalc'
import { AbilitySelect } from './AbilitySelect'
import { ItemSelect } from './ItemSelect'
import { PokemonTabsBar } from './PokemonTabsBar'
import { SpDistributionPanel } from './SpDistribution'
import { StatusToggle } from './StatusToggle'
import { BuildLibraryModal } from './BuildLibraryModal'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import type { StatKey } from '@/domain/models/Pokemon'
import { PanelHeader } from './panel/PanelHeader'
import { RegisterForm } from './panel/RegisterForm'
import { PokemonSelectSection } from './panel/PokemonSelectSection'
import { ConditionToggles } from './panel/ConditionToggles'
import { FormSections } from './panel/FormSections'
import { AbilityConditionSection } from './panel/AbilityConditionSection'
import { DefenderMovesSection } from './panel/DefenderMovesSection'
import { useRegisterForm } from './panel/useRegisterForm'
import { useResetHiddenToggles } from './panel/useResetHiddenToggles'

interface PokemonPanelProps {
  store: PokemonStore
  label: '攻撃側' | '防御側'
  showMoves?: boolean
}

export function PokemonPanel({ store, label, showMoves = false }: PokemonPanelProps) {
  const [showDefenderMoves, setShowDefenderMoves] = useState(false)
  const [showLibrary, setShowLibrary] = useState(false)
  const register = useRegisterForm(store)
  const computedStats = useStatCalc(store.baseStats, store.sp, store.statNatures, store.ranks)
  const side: 'attacker' | 'defender' = label === '攻撃側' ? 'attacker' : 'defender'

  const abilities = store.pokemonId
    ? (PokemonRepository.findById(store.pokemonId)?.abilities ?? [])
    : []

  // store.effectiveAbility はメガX/Y切り替え済みの正しい特性を保持している
  const megaAbility = store.isMega ? store.effectiveAbility : undefined

  useResetHiddenToggles(store, label)

  return (
    <div className="panel space-y-4">
      {/* ヘッダー */}
      <PanelHeader
        store={store}
        label={label}
        onOpenRegister={register.openRegisterForm}
        onOpenLibrary={() => setShowLibrary(true)}
      />

      {/* ポケモンタブ（パネル幅いっぱいの独立行） */}
      <PokemonTabsBar side={side} />

      {/* 個体登録フォーム */}
      {register.showRegisterForm && (
        <RegisterForm
          nicknameDraft={register.nicknameDraft}
          onChangeNickname={register.setNicknameDraft}
          onKeyDown={register.handleRegisterKeyDown}
          onConfirm={register.handleRegisterConfirm}
          onCancel={() => register.setShowRegisterForm(false)}
        />
      )}
      {register.registerError && <p className="text-[11px] text-danger-2">{register.registerError}</p>}
      {register.registerSuccess && <p className="text-[11px] text-accent">登録しました</p>}

      {showLibrary && (
        <BuildLibraryModal side={side} onClose={() => setShowLibrary(false)} />
      )}

      {/* ポケモン選択 */}
      <PokemonSelectSection store={store} label={label} side={side} />

      {store.pokemonId && (
        <>
          {/* SP配分 + ランク補正 + 性格（統合） */}
          <SpDistributionPanel
            sp={store.sp}
            stats={computedStats}
            onChangeSp={store.setSp}
            onSetPreset={store.setSpFull}
            ranks={store.ranks}
            onChangeRank={(stat: StatKey, rank: number) => store.setRank(stat, rank)}
            statNatures={store.statNatures}
            onChangeNature={(stat: StatKey, val: number) => store.setStatNature(stat, val)}
          />

          {/* 特性 */}
          <AbilitySelect
            value={store.abilityName}
            options={abilities}
            isMega={store.isMega}
            megaAbility={megaAbility}
            onChange={store.setAbility}
          />

          {/* 持ち物 */}
          <ItemSelect value={store.itemName} onChange={store.setItem} />

          {/* 状態異常 */}
          <StatusToggle value={store.status} onChange={store.setStatus} />

          <ConditionToggles store={store} label={label} />

          <FormSections store={store} />

          <AbilityConditionSection store={store} label={label} />

          {/* 技（攻撃側のみ） */}
          {showMoves && label === '攻撃側' && (
            <MoveSlots
              moves={store.moves}
              setMove={store.setMove}
              movePowers={store.movePowers}
              setMovePower={store.setMovePower}
              side="attacker"
              maxHP={computedStats.hp}
            />
          )}

          {/* 攻撃側被ダメ用の技（防御側のみ） */}
          {label === '防御側' && (
            <DefenderMovesSection
              store={store}
              maxHP={computedStats.hp}
              open={showDefenderMoves}
              onToggle={() => setShowDefenderMoves(!showDefenderMoves)}
            />
          )}
        </>
      )}
    </div>
  )
}
