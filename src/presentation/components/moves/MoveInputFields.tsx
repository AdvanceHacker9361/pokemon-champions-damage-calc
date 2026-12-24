import { useId, useState } from 'react'
import type { MoveData } from '@/domain/models/Move'
import { currentHp, moveRule, ruleDamage, receivedLabel, beatUpPowers } from '@/domain/calculators/FixedDamage'
import { useAttackerStore, useDefenderStore } from '@/presentation/store/pokemonStore'
import { useProgressionStore } from '@/presentation/store/progressionStore'

const button = 'h-8 rounded border border-edge px-2 text-xs text-fg-muted sm:h-7'

function NumberField({ label, description, prefix, value, max, auto, placeholder, change }: {
  label: string; description: string; prefix: string; value: number | null; max: number
  auto?: number; placeholder?: string; change: (n: number | null) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  return <div>
    <label htmlFor={id}>{label}</label>
    <div className="flex gap-1">
      <input id={id} inputMode="numeric" aria-label={prefix + description}
        aria-describedby={auto ? id + '-auto' : undefined}
        placeholder={auto ? '自動 ' + auto : placeholder}
        className="input-base h-8 w-0 min-w-0 flex-1 text-xs sm:h-7"
        value={draft ?? (value ? currentHp(max, value) : '')}
        onChange={e => {
          const raw = e.target.value.replace(/\D/g, '')
          setDraft(raw)
          change(raw ? currentHp(max, Number(raw)) : null)
        }}
        onBlur={() => setDraft(null)} />
      {auto && <span id={id + '-auto'} className="sr-only">空欄なら自動: {auto}</span>}
      {!!value && !label.startsWith('味方') && <button type="button" className={button}
        aria-label={description + (auto ? 'を自動に戻す' : 'を消す')}
        onClick={() => { setDraft(null); change(null) }}>{auto ? '自動' : '消す'}</button>}
    </div>
  </div>
}

export function MoveInputFields({ move, slot, side, userMax, targetMax, flingPower }: {
  move: MoveData; slot: 0 | 1 | 2 | 3; side: 'attacker' | 'defender'
  userMax: number; targetMax: number; flingPower: number | null
}) {
  const a = useAttackerStore()
  const d = useDefenderStore()
  const user = side === 'attacker' ? a : d
  const startA = useProgressionStore(s => s.attackerStartHp)
  const startD = useProgressionStore(s => s.defenderStartHp)
  const v = user.moveInputs[slot]
  const prefix = '技' + (slot + 1) + ' ' + move.name + ' '
  const rule = moveRule(move)
  const cls = 'space-y-1 text-[11px] tabular-nums text-fg-muted'
  if (move.special === 'fling') return <p className={cls}>{flingPower ? user.itemName + ' → 威力' + flingPower
    : user.itemName && user.itemName !== 'なし' ? user.itemName + 'は投げられません' : '持ち物なし（失敗）'}</p>
  if (move.special === 'beat-up') {
    const allies = v.allyBaseAtks.length ? v.allyBaseAtks : [0]
    const powers = beatUpPowers(user.baseStats.atk, allies)
    return <div className={cls}>
      {allies.map((n, i) => <NumberField key={i} prefix={prefix} label={'味方' + (i + 1)}
        description={'味方' + (i + 1) + 'のこうげき種族値'} placeholder="こうげき種族値"
        value={n} max={255} change={value => user.setMoveInput(slot, {
          allyBaseAtks: allies.map((x, j) => i === j ? value ?? 0 : x),
        })} />)}
      {allies.length < 5 && <button className={button} type="button"
        onClick={() => user.setMoveInput(slot, { allyBaseAtks: [...allies, 0] })}>＋味方</button>}
      <p aria-live="polite">{powers.length}発: 威力 {powers.join(' / ')}</p>
      <p>ひんし・状態異常の味方は除く</p>
    </div>
  }
  if (!rule || rule.type === 'fixed' || rule.type === 'ohko') return null
  if (side === 'defender') return <p className={cls}>進行中のHPで計算</p>
  const userAuto = currentHp(userMax, startA)
  const targetAuto = currentHp(targetMax, startD)
  const n = ruleDamage(rule, currentHp(userMax, v.userHp ?? userAuto), currentHp(targetMax, v.targetHp ?? targetAuto), v.receivedDamage ?? 0)
  return <div className={cls}>
    {(rule.type === 'hp-gap' || rule.type === 'user-hp') &&
      <NumberField prefix={prefix} label="自分HP" description="自分の現在HP" max={userMax} auto={userAuto}
        value={v.userHp} change={userHp => user.setMoveInput(slot, { userHp })} />}
    {(rule.type === 'hp-gap' || rule.type === 'half-target-hp') &&
      <NumberField prefix={prefix} label="相手HP" description="相手の現在HP" max={targetMax} auto={targetAuto}
        value={v.targetHp} change={targetHp => user.setMoveInput(slot, { targetHp })} />}
    {rule.type === 'reflect' && <NumberField prefix={prefix} label={receivedLabel(move.name)}
      description={receivedLabel(move.name) + 'ージ'} placeholder="未入力" max={Number.MAX_SAFE_INTEGER}
      value={v.receivedDamage} change={receivedDamage => user.setMoveInput(slot, { receivedDamage })} />}
    <p aria-live="polite">→ {n ? n + 'ダメ' : rule.type === 'reflect' ? '—' : '失敗'}</p>
  </div>
}
