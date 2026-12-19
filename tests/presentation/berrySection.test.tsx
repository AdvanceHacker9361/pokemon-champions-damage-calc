import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BerrySection } from '@/presentation/components/results/BerrySection'
import { BerryTab } from '@/presentation/components/results/BerryTab'
import { useProgressionStore } from '@/presentation/store/progressionStore'

const MAX_HP = 207 // 1/4 = 51, 1/3 = 69

const dBerry = () => useProgressionStore.getState().defenderBerry
const aBerry = () => useProgressionStore.getState().attackerBerry

beforeEach(() => useProgressionStore.getState().clear())
afterEach(() => {
  cleanup()
  useProgressionStore.getState().clear()
})

function cheek() {
  return screen.getByRole('button', { name: /ほおぶくろ/ })
}

describe('BerrySection: ほおぶくろトグル', () => {
  it('ON → OFF → ON で base と base+1/3 の間を正確に往復する（累積しない）', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    expect(dBerry().amount).toBe(51)
    expect(cheek()).toHaveAttribute('aria-pressed', 'false')
    expect(cheek()).toHaveTextContent('ほおぶくろ (+1/3: +69)')

    const seen: number[] = []
    for (let i = 0; i < 3; i++) {
      fireEvent.click(cheek())
      seen.push(dBerry().amount)
      expect(cheek()).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(cheek())
      seen.push(dBerry().amount)
      expect(cheek()).toHaveAttribute('aria-pressed', 'false')
    }
    expect(seen).toEqual([120, 51, 120, 51, 120, 51])
  })

  it('ON のままプリセットを選ぶと、きのみ基本量 + ほおぶくろが書かれる（しきい値は変わる）', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    fireEvent.click(cheek())
    fireEvent.click(screen.getByRole('button', { name: /^混乱実/ }))
    expect(dBerry()).toMatchObject({ amount: 69 + 69, thresholdPct: 25 })
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(69)
  })

  it('ON 中に手入力した合計を基準に、OFF で ほおぶくろ分だけ引く', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.change(screen.getByLabelText('きのみ回復量'), { target: { value: '40' } })
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(109)
    fireEvent.change(screen.getByLabelText('きのみ回復量'), { target: { value: '130' } })
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(61)
  })

  it('きのみ未設定（回復量0）ではトグルできない', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    expect(cheek()).toBeDisabled()
  })

  it('外部リセット（クリア）でトグルが解除され、再度 ON しても累積しない', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    fireEvent.click(cheek())
    expect(cheek()).toHaveAttribute('aria-pressed', 'true')

    // 回復量を 0 に戻す外部操作
    fireEvent.change(screen.getByLabelText('きのみ回復量'), { target: { value: '0' } })
    expect(cheek()).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    expect(dBerry().amount).toBe(51)
  })

  it('マウント時は store の値を基本量として扱い、トグルは OFF から始まる', () => {
    useProgressionStore.getState().setBerry('defender', { amount: 80 })
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    expect(cheek()).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(149)
  })

  it('ON 中に最大HPが変わると ほおぶくろ分を新しい 1/3 で書き直す', () => {
    const { rerender } = render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(120)
    rerender(<BerrySection side="defender" maxHp={300} />)
    expect(dBerry().amount).toBe(51 + 100)
    fireEvent.click(cheek())
    expect(dBerry().amount).toBe(51)
  })
})

describe('BerrySection: ステッパーとリサイクル', () => {
  it('ステッパーは h-8 w-8 sm:h-7 sm:w-7', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    for (const name of ['きのみ回復量を減らす', 'きのみ回復量を増やす']) {
      const btn = screen.getByRole('button', { name })
      expect(btn.className).toContain('h-8')
      expect(btn.className).toContain('w-8')
      expect(btn.className).toContain('sm:h-7')
      expect(btn.className).toContain('sm:w-7')
    }
  })

  it('リサイクルのショートカットは回復量 > 0 のときだけ出る', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    expect(screen.queryByRole('button', { name: /リサイクルを時系列に追加/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    expect(screen.getByRole('button', { name: /リサイクルを時系列に追加/ })).toBeInTheDocument()
  })

  it('防御側のリサイクルは side=defender の rearmBerry を末尾に追加する', () => {
    render(<BerrySection side="defender" maxHp={MAX_HP} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    fireEvent.click(screen.getByRole('button', { name: /リサイクルを時系列に追加/ }))
    const events = useProgressionStore.getState().events
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: 'rearmBerry', side: 'defender' })
  })

  it('BerryTab で攻撃側を選ぶと attackerBerry を編集し、リサイクルも side=attacker になる', () => {
    render(<BerryTab defenderMaxHp={207} attackerMaxHp={150} />)
    fireEvent.click(screen.getByRole('button', { name: '攻撃側' }))
    fireEvent.click(screen.getByRole('button', { name: /^混乱実/ }))
    expect(aBerry()).toMatchObject({ amount: 50, thresholdPct: 25 })
    expect(dBerry().amount).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: /リサイクルを時系列に追加/ }))
    expect(useProgressionStore.getState().events[0]).toMatchObject({ kind: 'rearmBerry', side: 'attacker' })
  })

  it('はんすう・しゅうかくは側ごとに独立', () => {
    render(<BerryTab defenderMaxHp={207} attackerMaxHp={150} />)
    fireEvent.click(screen.getByRole('button', { name: '攻撃側' }))
    fireEvent.change(screen.getByLabelText('きのみ回復量'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /はんすう/ }))
    fireEvent.click(screen.getByRole('button', { name: '晴/物拾' }))
    expect(aBerry()).toMatchObject({ cudChew: true, harvestChance: 1 })
    expect(dBerry()).toMatchObject({ cudChew: false, harvestChance: 0 })
  })

  it('BerryTab: プリセットは選択中の側の最大HPから量を決め、しきい値入力も編集できる', () => {
    render(<BerryTab defenderMaxHp={183} attackerMaxHp={175} />)
    fireEvent.click(screen.getByRole('button', { name: /^オボン/ }))
    expect(dBerry()).toMatchObject({ amount: 45, thresholdPct: 50 })
    fireEvent.change(screen.getByLabelText('きのみ発動しきい値（%）'), { target: { value: '25' } })
    expect(dBerry().thresholdPct).toBe(25)
    fireEvent.click(screen.getByRole('button', { name: '攻撃側' }))
    fireEvent.click(screen.getByRole('button', { name: /^混乱実/ }))
    expect(aBerry()).toMatchObject({ amount: 58, thresholdPct: 25 })
  })
})
