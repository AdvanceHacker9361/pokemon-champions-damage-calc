import { useRef, useState } from 'react'
import { useEffectivePassiveEffects } from '@/presentation/hooks/useEffectivePassiveEffects'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { BerryTab } from './BerryTab'
import { PassiveDamageTab } from './PassiveDamageTab'
import { PassiveRecoverTab } from './PassiveRecoverTab'

export type ProgressionTabKey = 'damage' | 'recover' | 'berry'

const TABS: { key: ProgressionTabKey; label: string }[] = [
  { key: 'damage', label: '定数ダメ' },
  { key: 'recover', label: '常時回復' },
  { key: 'berry', label: 'きのみ' },
]

export interface ProgressionTabsProps {
  defenderMaxHp: number
  attackerMaxHp: number
}

/**
 * 継続ルール（常時効果・きのみ）の設定タブ。
 * 単発イベントの追加はタイムライン直下のクイック追加バーが担当し、ここは毎ターン効くものだけを扱う。
 * 選択中のタブをもう一度押すとパネルを閉じる／開く。
 */
export function ProgressionTabs({ defenderMaxHp, attackerMaxHp }: ProgressionTabsProps) {
  const [active, setActive] = useState<ProgressionTabKey>('damage')
  const [open, setOpen] = useState(true)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const { effective } = useEffectivePassiveEffects()
  const defenderBerry = useProgressionStore(s => s.defenderBerry.amount > 0)
  const attackerBerry = useProgressionStore(s => s.attackerBerry.amount > 0)

  const damageCount = effective.filter(p => p.kind === 'damage' || p.kind === 'leechSeed').length
  const recoverCount = effective.filter(p => p.kind === 'recover').length
  const berryText = defenderBerry && attackerBerry ? '攻防' : defenderBerry ? '防' : attackerBerry ? '攻' : null

  const badgeOf: Record<ProgressionTabKey, { text: string; aria: string } | null> = {
    damage: damageCount > 0 ? { text: String(damageCount), aria: `定数ダメ ${damageCount}件` } : null,
    recover: recoverCount > 0 ? { text: String(recoverCount), aria: `常時回復 ${recoverCount}件` } : null,
    berry: berryText
      ? {
          text: `ON ${berryText}`,
          aria: `きのみ 設定中（${berryText === '攻防' ? '攻撃側・防御側' : berryText === '攻' ? '攻撃側' : '防御側'}）`,
        }
      : null,
  }

  function focusAndActivate(key: ProgressionTabKey) {
    setActive(key)
    setOpen(true)
    tabRefs.current[key]?.focus()
  }

  function handleClick(key: ProgressionTabKey) {
    if (key === active) setOpen(v => !v)
    else {
      setActive(key)
      setOpen(true)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault()
        focusAndActivate(TABS[(index - 1 + TABS.length) % TABS.length].key)
        break
      case 'ArrowRight':
        e.preventDefault()
        focusAndActivate(TABS[(index + 1) % TABS.length].key)
        break
      case 'Home':
        e.preventDefault()
        focusAndActivate(TABS[0].key)
        break
      case 'End':
        e.preventDefault()
        focusAndActivate(TABS[TABS.length - 1].key)
        break
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-[11px] font-medium text-fg-muted">継続ルールの設定</span>
        <span className="text-[11px] text-fg-muted">常時効果・きのみ</span>
      </div>
      <div
        role="tablist"
        aria-label="常時効果・きのみの設定"
        className="flex items-stretch gap-1 overflow-x-auto border-b border-edge"
      >
        {TABS.map((tab, index) => {
          const isActive = tab.key === active
          const badge = badgeOf[tab.key]
          return (
            <button
              key={tab.key}
              ref={node => { tabRefs.current[tab.key] = node }}
              type="button"
              role="tab"
              id={`progression-tab-${tab.key}`}
              aria-controls={`progression-tabpanel-${tab.key}`}
              aria-selected={isActive}
              aria-expanded={isActive ? open : undefined}
              aria-label={badge ? badge.aria : undefined}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleClick(tab.key)}
              onKeyDown={e => handleKeyDown(e, index)}
              className={`inline-flex h-8 flex-shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent-border ${
                isActive
                  ? 'border-accent text-accent'
                  : 'border-transparent text-fg-muted hover:bg-surface-3'
              }`}
            >
              {tab.label}
              {badge && <span className="count-pill" aria-hidden>{badge.text}</span>}
              {isActive && <span aria-hidden className="text-[11px]">{open ? '▾' : '▸'}</span>}
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`progression-tabpanel-${active}`}
        aria-labelledby={`progression-tab-${active}`}
        hidden={!open}
      >
        {active === 'damage' && <PassiveDamageTab defenderMaxHp={defenderMaxHp} attackerMaxHp={attackerMaxHp} />}
        {active === 'recover' && <PassiveRecoverTab defenderMaxHp={defenderMaxHp} attackerMaxHp={attackerMaxHp} />}
        {active === 'berry' && <BerryTab defenderMaxHp={defenderMaxHp} attackerMaxHp={attackerMaxHp} />}
      </div>
    </div>
  )
}
