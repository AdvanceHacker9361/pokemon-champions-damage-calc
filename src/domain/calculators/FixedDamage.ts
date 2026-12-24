import type { MoveData } from '../models/Move'
import type { MoveInput } from '../models/MoveInput'
import type { DamageCalcInput } from './damage/input'
import { isMoldBreaker, isProteanLike } from './damage/abilities'
import { calcRollPercent, type DamageResult } from '../models/DamageResult'

export type DamageRule =
  | { type: 'fixed'; damage: number }
  | { type: 'half-target-hp' | 'hp-gap' | 'user-hp' }
  | { type: 'ohko'; hitChance: number }
  | { type: 'reflect'; accepts: '物理' | '特殊' | 'any'; num: number; den: number }

export type MoveOutcome =
  | { kind: 'damage' }
  | { kind: 'rule'; targetHp: number; userHp: number; manual: boolean }
  | { kind: 'ohko'; hitChance: number; targetHp: number }
  | { kind: 'noEffect'; reason?: string }
  | { kind: 'failed'; reason: string; manual?: boolean }
  | { kind: 'needsInput'; message: string }

export function reflectRule(name: string): Extract<DamageRule, { type: 'reflect' }> {
  const accepts = name === 'カウンター' ? '物理' : name === 'ミラーコート' ? '特殊' : 'any'
  return { type: 'reflect', accepts, num: accepts === 'any' ? 3 : 2, den: accepts === 'any' ? 2 : 1 }
}

export function receivedLabel(name: string) {
  const { accepts } = reflectRule(name)
  return '受けた' + (accepts === 'any' ? '' : accepts) + 'ダメ'
}

export function moveRule(move: MoveData, iceUser = false): DamageRule | undefined {
  const type = move.special
  switch (type) {
    case 'fixed': return { type, damage: 50 }
    case 'half-target-hp': case 'hp-gap': case 'user-hp': return { type }
    case 'reflect': return reflectRule(move.name)
    case 'ohko': return { type, hitChance: move.name === 'ぜったいれいど' && !iceUser ? 0.2 : 0.3 }
  }
}

export function ruleDamage(rule: DamageRule, user: number, target: number, received = 0) {
  switch (rule.type) {
    case 'fixed': return rule.damage
    case 'half-target-hp': return Math.max(1, Math.floor(target / 2))
    case 'hp-gap': return Math.max(0, target - user)
    case 'user-hp': return user
    case 'ohko': return target
    case 'reflect': return received > 0 ? Math.max(1, Math.floor(received * rule.num / rule.den)) : 0
  }
}

export function beatUpPowers(baseAtk: number, allies: number[] = []) {
  return [baseAtk, ...allies.filter(n => n > 0)].map(n => 5 + Math.floor(n / 10))
}

export function currentHp(max: number, value?: number | null) {
  return Math.max(1, Math.min(max, value ?? max))
}

export interface RuleContext {
  moveInput?: MoveInput
  attackerStartHp?: number | null
  defenderStartHp?: number | null
}

export function calculateRule(input: DamageCalcInput, rule: DamageRule, immune: boolean): DamageResult {
  const { moveInput: v, defenderAbility, attackerAbility, move } = input
  const defenderMaxHp = input.defenderStats.hp
  const userHp = currentHp(input.attackerStats.hp, v?.userHp ?? input.attackerStartHp)
  const targetHp = currentHp(defenderMaxHp, v?.targetHp ?? input.defenderStartHp)
  const manual = v?.userHp != null || v?.targetHp != null
  const received = v?.receivedDamage ?? 0
  const sturdy = rule.type === 'ohko' && defenderAbility === 'がんじょう' && !isMoldBreaker(attackerAbility)
  const iceTarget = isProteanLike(defenderAbility) && input.defenderAbilityActivated && input.defenderProteanType
    ? input.defenderProteanType === 'こおり' : input.defenderTypes.includes('こおり')
  const blocked = immune || sturdy || (move.name === 'ぜったいれいど' && iceTarget)
  const n = blocked ? 0 : ruleDamage(rule, userHp, targetHp, received)
  const outcome: MoveOutcome = blocked ? { kind: 'noEffect', reason: sturdy ? 'がんじょうで無効' : undefined }
    : rule.type === 'hp-gap' && !n ? { kind: 'failed', reason: '相手HPが自分HP以下', manual }
    : rule.type === 'reflect' && !received ? { kind: 'needsInput', message: receivedLabel(move.name) + 'ージを入力するか、進行に加算してください' }
    : rule.type === 'ohko' ? { kind: 'ohko', hitChance: rule.hitChance, targetHp }
    : { kind: 'rule', targetHp, userHp, manual }
  const pct = calcRollPercent(n, defenderMaxHp)
  return {
    outcome, damageRule: rule, receivedDamage: v?.receivedDamage,
    rolls: Array(16).fill(n) as DamageResult['rolls'], min: n, max: n, basePower: 0,
    defenderMaxHp, percentMin: pct, percentMax: pct,
    koResult: !n ? { type: 'no-ko' }
      : rule.type === 'ohko' ? { type: 'chance', hits: 1, probability: rule.hitChance }
      : rule.type === 'fixed' || n >= targetHp ? { type: 'guaranteed', hits: Math.ceil(targetHp / n) }
      : { type: 'no-ko' },
  }
}
