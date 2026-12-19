import type { DamageResult } from '@/domain/models/DamageResult'
import type { AttackPayload } from '@/presentation/store/progressionStore'
import { buildAttackPayload, type BuildAttackPayloadParams } from '../buildAttackPayload'

/** 結果行から「+ 加算」ペイロードを組み立てるための入力 */
export type RowAttackPayloadInput = Omit<
  BuildAttackPayloadParams,
  'perHitRolls' | 'critPerHitRolls' | 'weakArmorPerHitRolls' | 'weakArmorCritPerHitRolls'
> & {
  /** ヒット別ロール（時系列でヒット間のきのみ発動を再現するため） */
  perHitResults?: DamageResult[]
  critPerHitResults?: DamageResult[]
  weakArmorPerHitResults?: DamageResult[]
  weakArmorCritPerHitResults?: DamageResult[]
  /** シェルアームズが物理（接触）技として計算された */
  shellSideArmPhysical?: boolean
}

const toRolls = (results: DamageResult[] | undefined): number[][] | undefined =>
  results?.map(r => Array.from(r.rolls))

/** addAttack へ渡す AttackPayload（シェルアームズの物理化は接触技として保存） */
export function buildRowAttackPayload(input: RowAttackPayloadInput): AttackPayload {
  const {
    perHitResults, critPerHitResults, weakArmorPerHitResults, weakArmorCritPerHitResults,
    shellSideArmPhysical, ...rest
  } = input
  const payload = buildAttackPayload({
    ...rest,
    perHitRolls: toRolls(perHitResults),
    critPerHitRolls: toRolls(critPerHitResults),
    weakArmorPerHitRolls: toRolls(weakArmorPerHitResults),
    weakArmorCritPerHitRolls: toRolls(weakArmorCritPerHitResults),
  })
  // シェルアームズの物理化は接触技になる（ゴツゴツメット等の接触判定に使う）
  return shellSideArmPhysical ? { ...payload, contact: true } : payload
}
