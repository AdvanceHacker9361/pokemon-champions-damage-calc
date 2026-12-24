export interface MoveInput {
  userHp: number | null
  targetHp: number | null
  receivedDamage: number | null
  allyBaseAtks: number[]
}

export type MoveInputs = [MoveInput, MoveInput, MoveInput, MoveInput]

export function emptyMoveInput(): MoveInput {
  return { userHp: null, targetHp: null, receivedDamage: null, allyBaseAtks: [] }
}

export function cloneMoveInputs(values?: MoveInputs): MoveInputs {
  const positive = (n: number | null) => n === null || (Number.isSafeInteger(n) && n > 0)
  function copy(index: number): MoveInput {
    const v = Array.isArray(values) && values.length === 4 ? values[index] : null
    if (!v || !positive(v.userHp) || !positive(v.targetHp) || !positive(v.receivedDamage) ||
        !Array.isArray(v.allyBaseAtks) || v.allyBaseAtks.length > 5 ||
        !v.allyBaseAtks.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return emptyMoveInput()
    return { ...v, allyBaseAtks: [...v.allyBaseAtks] }
  }
  return [copy(0), copy(1), copy(2), copy(3)]
}
