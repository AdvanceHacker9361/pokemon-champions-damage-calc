import { describe, expect, it } from 'vitest'
import {
  INSERT_EVENT_ACTIONS,
  INSERT_EVENT_GROUPS,
  INSERT_EVENT_GROUP_LABELS,
  QUICK_ADD_ACTIONS,
  findInsertEventAction,
  partitionInsertActions,
  type InsertEventCtx,
} from '@/presentation/components/results/eventInsertActions'

const BOTH_MEGA: InsertEventCtx = { attackerCanMega: true, defenderCanMega: true }
const NO_MEGA: InsertEventCtx = { attackerCanMega: false, defenderCanMega: false }

describe('EventInsertMenu catalog', () => {
  it('groups: HP変動・反撃 / ターン・身代わり・痛み分け / メガシンカ・きのみ の3種', () => {
    expect(INSERT_EVENT_GROUPS).toEqual(['hp', 'turn', 'mega'])
    expect(INSERT_EVENT_GROUP_LABELS.hp).toBe('HP変動・反撃')
    expect(INSERT_EVENT_GROUP_LABELS.turn).toBe('ターン・身代わり・痛み分け')
    expect(INSERT_EVENT_GROUP_LABELS.mega).toBe('メガシンカ・きのみ')
  })

  it('HP変動・反撃グループに被ダメと定数ダメ/回復の5アクションが揃っている', () => {
    const keys = INSERT_EVENT_ACTIONS.filter(a => a.group === 'hp').map(a => a.key)
    expect(keys).toEqual(['incoming', 'defenderConst', 'defenderRecover', 'attackerConst', 'attackerRecover'])
  })

  it('ターン・身代わり・痛み分けグループに5アクションが揃っている', () => {
    const keys = INSERT_EVENT_ACTIONS.filter(a => a.group === 'turn').map(a => a.key)
    expect(keys).toEqual([
      'painSplit',
      'setupTurn-attacker',
      'setupTurn-defender',
      'substitute-defender',
      'substitute-attacker',
    ])
  })

  it('メガシンカ・きのみグループにメガ2件とリサイクル2件が揃っている', () => {
    const keys = INSERT_EVENT_ACTIONS.filter(a => a.group === 'mega').map(a => a.key)
    expect(keys).toEqual(['megaEvolve-attacker', 'megaEvolve-defender', 'rearmBerry-attacker', 'rearmBerry-defender'])
  })

  it('全14アクションが存在し、すべて いずれかのグループに属する', () => {
    expect(INSERT_EVENT_ACTIONS).toHaveLength(14)
    for (const a of INSERT_EVENT_ACTIONS) expect(INSERT_EVENT_GROUPS).toContain(a.group)
  })

  it('宿り木 (leechSeed) はカタログに含まれない（V3.18.0でカタログ方式へ移行のため撤去）', () => {
    const hasLeechSeed = INSERT_EVENT_ACTIONS.some(a =>
      a.key.toLowerCase().includes('leech') || a.label.includes('宿り木')
    )
    expect(hasLeechSeed).toBe(false)
  })

  it('全アクションの key が一意', () => {
    const keys = INSERT_EVENT_ACTIONS.map(a => a.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('findInsertEventAction はキーで引ける／未知キーは undefined', () => {
    expect(findInsertEventAction('painSplit')?.label).toBe('＋痛み分け')
    expect(findInsertEventAction('does-not-exist')).toBeUndefined()
  })
})

describe('disabled(ctx) ルール', () => {
  it('メガ以外のアクションは attackerCanMega/defenderCanMega に関わらず常に有効', () => {
    const nonMega = INSERT_EVENT_ACTIONS.filter(a => !a.key.startsWith('megaEvolve'))
    for (const action of nonMega) {
      expect(action.disabled(BOTH_MEGA)).toBe(false)
      expect(action.disabled(NO_MEGA)).toBe(false)
    }
  })

  it('攻撃側メガは attackerCanMega のみを見る', () => {
    const action = findInsertEventAction('megaEvolve-attacker')!
    expect(action.disabled({ attackerCanMega: true, defenderCanMega: false })).toBe(false)
    expect(action.disabled({ attackerCanMega: false, defenderCanMega: true })).toBe(true)
  })

  it('防御側メガは defenderCanMega のみを見る', () => {
    const action = findInsertEventAction('megaEvolve-defender')!
    expect(action.disabled({ attackerCanMega: false, defenderCanMega: true })).toBe(false)
    expect(action.disabled({ attackerCanMega: true, defenderCanMega: false })).toBe(true)
  })

  it('両側メガ可なら両方有効、両側メガ不可なら両方無効', () => {
    const attackerMega = findInsertEventAction('megaEvolve-attacker')!
    const defenderMega = findInsertEventAction('megaEvolve-defender')!
    expect(attackerMega.disabled(BOTH_MEGA)).toBe(false)
    expect(defenderMega.disabled(BOTH_MEGA)).toBe(false)
    expect(attackerMega.disabled(NO_MEGA)).toBe(true)
    expect(defenderMega.disabled(NO_MEGA)).toBe(true)
  })
})

describe('dispatch 種別の整合性', () => {
  it('setupTurn-* は setupTurn ディスパッチかつ side が key と一致', () => {
    const attacker = findInsertEventAction('setupTurn-attacker')!
    const defender = findInsertEventAction('setupTurn-defender')!
    expect(attacker.dispatch).toEqual({ type: 'setupTurn', side: 'attacker' })
    expect(defender.dispatch).toEqual({ type: 'setupTurn', side: 'defender' })
  })

  it('megaEvolve-* は megaEvolve ディスパッチかつ side が key と一致', () => {
    const attacker = findInsertEventAction('megaEvolve-attacker')!
    const defender = findInsertEventAction('megaEvolve-defender')!
    expect(attacker.dispatch).toEqual({ type: 'megaEvolve', side: 'attacker' })
    expect(defender.dispatch).toEqual({ type: 'megaEvolve', side: 'defender' })
  })

  it('rearmBerry-* は rearmBerry ディスパッチかつ side が key と一致', () => {
    const attacker = findInsertEventAction('rearmBerry-attacker')!
    const defender = findInsertEventAction('rearmBerry-defender')!
    expect(attacker.dispatch).toEqual({ type: 'rearmBerry', side: 'attacker' })
    expect(defender.dispatch).toEqual({ type: 'rearmBerry', side: 'defender' })
  })

  it('substitute-* は substitute ディスパッチかつ side が key と一致・ラベルに側を明示', () => {
    const attacker = findInsertEventAction('substitute-attacker')!
    const defender = findInsertEventAction('substitute-defender')!
    expect(attacker.dispatch).toEqual({ type: 'substitute', side: 'attacker' })
    expect(defender.dispatch).toEqual({ type: 'substitute', side: 'defender' })
    expect(attacker.label).toContain('みがわり（攻撃側）')
    expect(defender.label).toContain('みがわり（防御側）')
    expect(attacker.group).toBe('turn')
  })

  it('残りは event ディスパッチで kind が key と一致', () => {
    for (const key of ['incoming', 'painSplit', 'defenderConst', 'defenderRecover', 'attackerConst', 'attackerRecover']) {
      const action = findInsertEventAction(key)!
      expect(action.dispatch).toEqual({ type: 'event', kind: key })
    }
  })
})

describe('partitionInsertActions（出し分け）', () => {
  const keysOf = (ctx: InsertEventCtx) => {
    const p = partitionInsertActions(ctx)
    return {
      primary: p.primary.flatMap(g => g.actions.map(a => a.key)),
      deferred: p.deferred.map(a => a.key),
    }
  }

  it('メガ不可ならメガ項目は primary にも deferred にも出ない', () => {
    const { primary, deferred } = keysOf(NO_MEGA)
    expect(primary).not.toContain('megaEvolve-attacker')
    expect(primary).not.toContain('megaEvolve-defender')
    expect(deferred).not.toContain('megaEvolve-attacker')
  })

  it('メガ可なら対応する側のメガ項目が primary に出る', () => {
    expect(keysOf({ attackerCanMega: true, defenderCanMega: false }).primary)
      .toEqual(expect.arrayContaining(['megaEvolve-attacker']))
    expect(keysOf({ attackerCanMega: true, defenderCanMega: false }).primary)
      .not.toContain('megaEvolve-defender')
  })

  it('きのみ未設定のリサイクルは deferred、設定済みなら primary', () => {
    const none = keysOf({ ...BOTH_MEGA, hasAttackerBerry: false, hasDefenderBerry: false })
    expect(none.deferred).toEqual(['rearmBerry-attacker', 'rearmBerry-defender'])
    expect(none.primary).not.toContain('rearmBerry-attacker')

    const defOnly = keysOf({ ...BOTH_MEGA, hasAttackerBerry: false, hasDefenderBerry: true })
    expect(defOnly.deferred).toEqual(['rearmBerry-attacker'])
    expect(defOnly.primary).toContain('rearmBerry-defender')
  })

  it('きのみフラグ未指定（undefined）は設定済み扱いで primary に出る', () => {
    const r = keysOf(BOTH_MEGA)
    expect(r.deferred).toEqual([])
    expect(r.primary).toEqual(expect.arrayContaining(['rearmBerry-attacker', 'rearmBerry-defender']))
  })

  it('全部可視のとき primary は14件すべて', () => {
    expect(keysOf(BOTH_MEGA).primary).toHaveLength(14)
  })
})

describe('QUICK_ADD_ACTIONS', () => {
  it('頻出4件が既存アクションキーを指す', () => {
    expect(QUICK_ADD_ACTIONS.map(q => q.key)).toEqual([
      'incoming', 'defenderRecover', 'defenderConst', 'setupTurn-attacker',
    ])
    for (const q of QUICK_ADD_ACTIONS) expect(findInsertEventAction(q.key)).toBeDefined()
  })
})
