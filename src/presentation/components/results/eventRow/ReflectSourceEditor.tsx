import { useRef, useState } from 'react'
import type { ResolvedEvent } from '@/presentation/hooks/useBattleSequence'
import { useProgressionStore } from '@/presentation/store/progressionStore'
import { Hint } from './rowParts'

const button = 'h-8 rounded border border-edge px-2 text-xs text-fg-muted sm:h-7'

export function ReflectSourceEditor({ row }: { row: ResolvedEvent }) {
  const update = useProgressionStore(s => s.updateEvent)
  const insert = useProgressionStore(s => s.addEventAfter)
  const [editing, setEditing] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const ev = row.event
  if (ev.kind !== 'attack' && ev.kind !== 'incoming') return null
  if (row.rule?.type !== 'reflect') return <Hint>{row.ruleHint}</Hint>
  if (editing || ev.receivedDamage != null) return <Hint>
    受けたダメージ
    <input aria-label="受けたダメージ（手動）" inputMode="numeric" autoFocus={editing}
      className="input-base h-8 w-20 text-xs sm:h-7" value={ev.receivedDamage ?? ''}
      onChange={e => {
        const value = e.target.value.replace(/\D/g, '')
        setEditing(true)
        update(ev.id, { receivedDamage: value ? Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Number(value))) : null })
      }} />
    <button type="button" className={button} onClick={() => {
      update(ev.id, { receivedDamage: null })
      setEditing(false)
      requestAnimationFrame(() => trigger.current?.focus())
    }}>自動に戻す</button>
  </Hint>
  return <Hint>
    {row.ruleHint}
    {row.missingSource && ev.kind === 'attack' && <button type="button" className={button} onClick={() => {
      const events = useProgressionStore.getState().events
      const idx = events.findIndex(e => e.id === ev.id)
      insert(events[idx - 1]?.id ?? '__start__', { kind: 'incoming', moveName: null, crit: false })
    }}>被ダメを前に追加</button>}
    <button type="button" className={button} ref={trigger} onClick={() => setEditing(true)}>手動で入力</button>
  </Hint>
}
