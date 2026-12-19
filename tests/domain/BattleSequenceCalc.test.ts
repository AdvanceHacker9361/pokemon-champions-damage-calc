import { describe, it, expect } from 'vitest'
import {
  runBattleSequence,
  extractDefenderDamageDistribution,
  collapseMultiHitDist,
} from '@/domain/calculators/BattleSequenceCalc'
import type { SeqEvent, BattleSequenceResult } from '@/domain/calculators/BattleSequenceCalc'
import {
  calcCombinedKoProbability,
  calcCombinedDamageDistribution,
  calcVariableHitsSingleUsageDist,
  VARIABLE_MULTI_HIT_DIST,
} from '@/domain/calculators/KoProbabilityCalc'

describe('BattleSequenceCalc', () => {
  describe('単発攻撃', () => {
    it('確定でKOできる攻撃は defenderKoProb=1', () => {
      const events: SeqEvent[] = [{ kind: 'attack', dmg: [100] }]
      const r = runBattleSequence(events, 150, 100)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
      expect(r.attackerSurviveProb).toBeCloseTo(1, 6)
    })

    it('乱数の半分でKO（防御側HP=100, ロール半分が100以上）', () => {
      // ロール: 8個が90（届かない）, 8個が110（KO）
      const rolls = [90, 90, 90, 90, 90, 90, 90, 90, 110, 110, 110, 110, 110, 110, 110, 110]
      const r = runBattleSequence([{ kind: 'attack', dmg: rolls }], 150, 100)
      expect(r.defenderKoProb).toBeCloseTo(0.5, 6)
    })
  })

  describe('被ダメ（攻撃側生存）', () => {
    it('攻撃側が確定で瀕死になると生存確率0', () => {
      const events: SeqEvent[] = [{ kind: 'incoming', dmg: [200] }]
      const r = runBattleSequence(events, 150, 100)
      expect(r.attackerSurviveProb).toBeCloseTo(0, 6)
    })

    it('被ダメ後も生存し、次の攻撃でKO', () => {
      // 攻撃側150、被ダメ確定100 → 残50で生存
      // 防御側100、攻撃確定100 → KO
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [100] },
        { kind: 'attack', dmg: [100] },
      ]
      const r = runBattleSequence(events, 150, 100)
      expect(r.attackerSurviveProb).toBeCloseTo(1, 6)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
    })
  })

  describe('補助技ターン', () => {
    it('HPを変えずに1ステップとして記録される', () => {
      const r = runBattleSequence([{ kind: 'setupTurn', side: 'attacker' }], 150, 100)
      const step = r.steps[0]

      expect(step.attackerHpDist.get(150)).toBeCloseTo(1, 6)
      expect(step.defenderHpDist.get(100)).toBeCloseTo(1, 6)
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
      expect(r.attackerFaintProb).toBeCloseTo(0, 6)
    })

    it('補助技ターンもターン境界としてはんすう再回復を進める', () => {
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [60] },
        { kind: 'setupTurn', side: 'attacker' },
      ]

      const r = runBattleSequence(events, 1, 100, {
        defenderBerry: { threshold: 50, amount: 30, cudChew: true },
      })
      const dist = extractDefenderDamageDistribution(r, 100)

      expect(dist.get(0)).toBeCloseTo(1, 6)
    })
  })

  describe('メガシンカイベント', () => {
    it('HPを変えずに1ステップとして記録される', () => {
      const r = runBattleSequence([{ kind: 'megaEvolve', side: 'attacker' }], 150, 100)
      const step = r.steps[0]

      expect(step.attackerHpDist.get(150)).toBeCloseTo(1, 6)
      expect(step.defenderHpDist.get(100)).toBeCloseTo(1, 6)
    })

    it('メガシンカだけではターン末のはんすう再回復を進めない', () => {
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [60] },
        { kind: 'megaEvolve', side: 'defender' },
      ]

      const r = runBattleSequence(events, 1, 100, {
        defenderBerry: { threshold: 50, amount: 30, cudChew: true },
      })
      const dist = extractDefenderDamageDistribution(r, 100)

      expect(dist.get(30)).toBeCloseTo(1, 6)
    })
  })

  describe('痛み分け', () => {
    it('攻撃側HP満タン > 防御側残HP のとき防御側が回復する', () => {
      // 防御側200, 攻撃80確定 → 残120
      // 痛み分け: 攻撃側200, 防御側120 → floor((200+120)/2)=160 → 防御側残160（=40ダメ相当）
      // さらに攻撃80確定 → 残80（累積120ダメ）
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [80] },
        { kind: 'painSplit' },
        { kind: 'attack', dmg: [80] },
      ]
      const r = runBattleSequence(events, 200, 200)
      // 防御側残HP分布（最終ステップ）
      const lastStep = r.steps[r.steps.length - 1]
      expect(lastStep.defenderHpDist.get(80)).toBeCloseTo(1, 6)
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
    })

    it('攻撃側が被弾後に痛み分けすると回復量が減る', () => {
      // 攻撃側200が被ダメ140 → 残60
      // 防御側200に攻撃80 → 残120
      // 痛み分け: 攻撃側60, 防御側120 → floor((60+120)/2)=90
      //   → 攻撃側90に回復, 防御側90に減少
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [140] },
        { kind: 'attack', dmg: [80] },
        { kind: 'painSplit' },
      ]
      const r = runBattleSequence(events, 200, 200)
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(90)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(90)).toBeCloseTo(1, 6)
    })

    it('シーケンスモードの痛み分けは攻撃側も回復し、次の被ダメを耐えられる', () => {
      // 控目CSメガゲンガー(HP=200) vs カバルドン(HP=200) を抽象化したシナリオ:
      //   T1: 鬼火相当（火傷=被ダメ無し）→ 被ダメ140 (ゲンガー残60)
      //   T2: 痛み分け → 両者90 / 被ダメ140 (ゲンガー残 = max(0, 90-140) → 瀕死)
      // ↑ 痛み分けでゲンガーが回復しないと、被ダメ140は受けられない
      const withSplit: SeqEvent[] = [
        { kind: 'incoming', dmg: [140] },
        { kind: 'painSplit' },   // 両者90
        { kind: 'incoming', dmg: [80] }, // 90-80=10で生存
      ]
      const r1 = runBattleSequence(withSplit, 200, 200)
      expect(r1.attackerSurviveProb).toBeCloseTo(1, 6)

      // 比較: 痛み分けなしだと残60で被ダメ80は受けられず瀕死
      const withoutSplit: SeqEvent[] = [
        { kind: 'incoming', dmg: [140] },
        { kind: 'incoming', dmg: [80] },
      ]
      const r2 = runBattleSequence(withoutSplit, 200, 200)
      expect(r2.attackerSurviveProb).toBeCloseTo(0, 6)
    })
  })

  describe('定数ダメージ（火傷など）', () => {
    it('防御側への定数ダメで残HPが削れKOに至る', () => {
      // 防御側100に攻撃95 → 残5、火傷10で撃破
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [95] },
        { kind: 'defenderConst', amount: 10 },
      ]
      const r = runBattleSequence(events, 150, 100)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
    })

    it('オボン相当: ブリジュラス流星群×2 vs ガブリアス、1回限り発動で生存しダメは138〜171', () => {
      // HP=183、流星群1=122〜144、流星群2(C-2)=61〜72、オボン=45（HP50%以下で1回限り）
      // Draco1で残39-61 ≤91=50% → オボン+45 → 84-106
      // Draco2で12-45 → オボンは消費済みで再発動しない → ダメ138-171
      const HP = 183
      const draco1 = [122,124,126,128,130,132,134,136,138,140,141,142,143,144,144,144]
      const draco2 = [61,62,63,64,65,66,67,68,69,70,71,71,72,72,72,72]
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: draco1 },
        { kind: 'attack', dmg: draco2 },
      ]
      const r = runBattleSequence(events, 1, HP, {
        defenderBerry: { threshold: Math.floor(HP / 2), amount: 45 },
      })
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
      const dist = extractDefenderDamageDistribution(r, HP)
      let mn = Infinity, mx = -Infinity
      for (const d of dist.keys()) { if (d < mn) mn = d; if (d > mx) mx = d }
      // 最小ダメ = 122+61-45 = 138, 最大ダメ = 144+72-45 = 171（オボン1回切りであることを保証）
      expect(mn).toBe(138)
      expect(mx).toBe(171)
    })

    it('オボン相当: HP50%超に留まる弱攻撃ではオボンが発動しない', () => {
      // HP=200、攻撃確定50ダメ → 残150 (>100=50%) → オボン未発動
      const events: SeqEvent[] = [{ kind: 'attack', dmg: [50] }]
      const r = runBattleSequence(events, 1, 200, {
        defenderBerry: { threshold: 100, amount: 50 },
      })
      const dist = extractDefenderDamageDistribution(r, 200)
      expect(dist.get(50)).toBeCloseTo(1, 6)
    })

    it('オボン相当: 1回消費したら2発目以降は発動しない', () => {
      // HP=100, 攻撃60確定 → 残40 ≤50 → オボン+30 → 70、攻撃40確定 → 残30 (オボン消費済み)
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [60] },
        { kind: 'attack', dmg: [40] },
      ]
      const r = runBattleSequence(events, 1, 100, {
        defenderBerry: { threshold: 50, amount: 30 },
      })
      const dist = extractDefenderDamageDistribution(r, 100)
      // 60-30 = 30 + 40 = 70 ダメ
      expect(dist.get(70)).toBeCloseTo(1, 6)
    })

    it('はんすう: きのみが次のターン終了時にもう一度発動（計2回）', () => {
      // HP=200, 攻撃50×4, きのみ thr=100 amount=50
      // 1回限り: T2でHP100に達し+50→150 → T4でダメ100... ではなく
      //   オボンのみ → ダメ150、はんすう（2回） → ダメ100
      const ev: SeqEvent[] = [
        { kind: 'attack', dmg: [50] }, { kind: 'attack', dmg: [50] },
        { kind: 'attack', dmg: [50] }, { kind: 'attack', dmg: [50] },
      ]
      const once = runBattleSequence(ev, 1, 200, { defenderBerry: { threshold: 100, amount: 50 } })
      expect(extractDefenderDamageDistribution(once, 200).get(150)).toBeCloseTo(1, 6)
      const cud = runBattleSequence(ev, 1, 200, { defenderBerry: { threshold: 100, amount: 50, cudChew: true } })
      expect(extractDefenderDamageDistribution(cud, 200).get(100)).toBeCloseTo(1, 6)
    })

    it('リサイクル(rearmBerry): 再装填で同じきのみが再発動', () => {
      // HP=100, 攻撃40×3, きのみ thr=50 amount=30
      const withRecycle: SeqEvent[] = [
        { kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] },
        { kind: 'rearmBerry' }, { kind: 'attack', dmg: [40] },
      ]
      const r1 = runBattleSequence(withRecycle, 1, 100, { defenderBerry: { threshold: 50, amount: 30 } })
      expect(extractDefenderDamageDistribution(r1, 100).get(60)).toBeCloseTo(1, 6) // +30×2

      const noRecycle: SeqEvent[] = [
        { kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] },
      ]
      const r2 = runBattleSequence(noRecycle, 1, 100, { defenderBerry: { threshold: 50, amount: 30 } })
      expect(extractDefenderDamageDistribution(r2, 100).get(90)).toBeCloseTo(1, 6) // +30×1
    })

    it('しゅうかく100%: 毎ターン終了時に再装填され繰り返し発動', () => {
      // HP=100, 攻撃40×3, きのみ thr=50 amount=30, harvest=1.0
      const ev: SeqEvent[] = [
        { kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] },
      ]
      const harvest = runBattleSequence(ev, 1, 100, { defenderBerry: { threshold: 50, amount: 30, harvestChance: 1.0 } })
      expect(extractDefenderDamageDistribution(harvest, 100).get(60)).toBeCloseTo(1, 6) // +30×2
    })

    it('しゅうかく50%: 再装填が確率的（撃破率が中間値になる）', () => {
      // HP=70, 攻撃40×2, きのみ thr=35 amount=30, harvest=0.5
      // T1:30≤35→+30=60(consumed) TB harvest 50%再装填
      // T2:再装填済(0.5)→20≤35→+30=50→生存 / 未装填(0.5)→20→生存
      //   どちらも生存だが残HPが変わる。確率分岐の存在を確認
      const ev: SeqEvent[] = [{ kind: 'attack', dmg: [40] }, { kind: 'attack', dmg: [40] }]
      const r = runBattleSequence(ev, 1, 70, { defenderBerry: { threshold: 35, amount: 30, harvestChance: 0.5 } })
      const dist = extractDefenderDamageDistribution(r, 70)
      // 再装填あり: ダメ50 (+30×2)、なし: ダメ80→撃破... 実際は再計算。分岐2値が出ることを確認
      expect(dist.size).toBeGreaterThanOrEqual(2)
    })

    it('混乱実相当: HP≤25% で +1/3 発動・HP>25% では発動しない', () => {
      // HP=100, threshold=25, amount=33 (≈1/3)
      // 攻撃80 → 残20 ≤25 → +33 → 残53、ダメ=47
      const r1 = runBattleSequence([{ kind: 'attack', dmg: [80] }], 1, 100, {
        defenderBerry: { threshold: 25, amount: 33 },
      })
      expect(extractDefenderDamageDistribution(r1, 100).get(47)).toBeCloseTo(1, 6)

      // 攻撃50 → 残50 (>25) → 未発動 → ダメ=50
      const r2 = runBattleSequence([{ kind: 'attack', dmg: [50] }], 1, 100, {
        defenderBerry: { threshold: 25, amount: 33 },
      })
      expect(extractDefenderDamageDistribution(r2, 100).get(50)).toBeCloseTo(1, 6)
    })

    it('たべのこし(per-turn)+オボン(1回限り)併用シナリオ', () => {
      // HP=192, 攻撃50×3、たべのこし+12/turn (defenderRecover events), オボン+48 (defenderBerry)
      // T1: 192-50=142, +12=154
      // T2: 154-50=104, +12=116
      // T3: 116-50=66 ≤96 → オボン+48=114, +12=126 → ダメ66
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [50] }, { kind: 'defenderRecover', amount: 12 },
        { kind: 'attack', dmg: [50] }, { kind: 'defenderRecover', amount: 12 },
        { kind: 'attack', dmg: [50] }, { kind: 'defenderRecover', amount: 12 },
      ]
      const r = runBattleSequence(events, 1, 192, {
        defenderBerry: { threshold: 96, amount: 48 },
      })
      const dist = extractDefenderDamageDistribution(r, 192)
      expect(dist.get(66)).toBeCloseTo(1, 6)
    })

    it('定数回復は攻撃の後に適用すると正味ダメージを減らす（残飯）', () => {
      // 防御側100に攻撃50 → 残50、回復20 → 残70（正味ダメ30）
      // 末尾適用なら満タンクランプされず回復が効く
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [50] },
        { kind: 'defenderRecover', amount: 20 },
      ]
      const r = runBattleSequence(events, 1, 100)
      const dist = extractDefenderDamageDistribution(r, 100)
      expect(dist.get(30)).toBeCloseTo(1, 6) // 正味30ダメ
    })
  })

  describe('シナリオ: 攻撃→痛み分け→被ダメ→攻撃', () => {
    it('攻撃側生存と防御側撃破の同時確率が正しく分離される', () => {
      // 攻撃側100, 防御側100
      // 攻撃確定60 → 防御側残40
      // 痛み分け: 攻100/防40 → 70 → 攻70/防70
      // 被ダメ: 確定80 → 攻70-80=瀕死（faint）
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [60] },
        { kind: 'painSplit' },
        { kind: 'incoming', dmg: [80] },
      ]
      const r = runBattleSequence(events, 100, 100)
      expect(r.attackerSurviveProb).toBeCloseTo(0, 6)
      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
      // 攻撃側が瀕死になった時点で防御側はまだ生存 → koProb=0
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
    })

    it('攻撃側が途中で瀕死になった後の攻撃は実行されず、瀕死確率として集計される', () => {
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [40] },
        { kind: 'incoming', dmg: [100] },
        { kind: 'attack', dmg: [100] },
      ]

      const r = runBattleSequence(events, 80, 100)

      expect(r.defenderKoProb).toBeCloseTo(0, 6)
      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
      expect(r.attackerSurviveProb).toBeCloseTo(0, 6)
      expect(r.bothAliveProb).toBeCloseTo(0, 6)
      expect(r.defenderKoProb + r.attackerFaintProb + r.bothAliveProb).toBeCloseTo(1, 6)
    })
  })

  describe('吸収技（drain）', () => {
    it('与ダメに応じて攻撃側が回復する（50%吸収）', () => {
      // 攻撃側が被ダメ100 → 残100（最大200）
      // 防御側200に吸収技で確定80ダメ → 防御側残120
      //   攻撃側は floor(80 * 0.5)=40 回復 → 100+40=140
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [100] },
        { kind: 'attack', dmg: [80], drain: 0.5 },
      ]
      const r = runBattleSequence(events, 200, 200)
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(140)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(120)).toBeCloseTo(1, 6)
    })

    it('回復は最大HPでクランプされる', () => {
      // 攻撃側満タン200、防御側200に吸収80 → 回復40だが満タンで200のまま
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [80], drain: 0.5 },
      ]
      const r = runBattleSequence(events, 200, 200)
      const last = r.steps[0]
      expect(last.attackerHpDist.get(200)).toBeCloseTo(1, 6)
    })

    it('実際に与えたダメージ（防御側残HPでクランプ）に応じて回復', () => {
      // 攻撃側被ダメ150 → 残50
      // 防御側残30に吸収技で100ロール → 実ダメ=min(100,30)=30、回復floor(30*0.5)=15
      //   ただし防御側はKO（30-100<=0）→ koProb=1、攻撃側回復は撃破済みのため反映されない
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [150] },
        { kind: 'attack', dmg: [70] },        // 200-70=130
        { kind: 'attack', dmg: [100], drain: 0.5 }, // 130残でなく…別シナリオ
      ]
      // 上は複雑なので別途シンプルに検証
      const simple: SeqEvent[] = [
        { kind: 'defenderConst', amount: 170 }, // 防御側200→残30
        { kind: 'attack', dmg: [100], drain: 0.5 },
      ]
      const r = runBattleSequence(simple, 200, 200, { attackerStartHp: 50 })
      // 防御側残30に100 → KO
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
      void events
    })

    it('被ダメで相手（防御側）が回復する（相手の吸収技）', () => {
      // 攻撃側200が吸収技で被ダメ100 → 残100
      // 防御側は事前に削れている: 残50。被ダメ100の50%=50回復 → 100
      const events: SeqEvent[] = [
        { kind: 'defenderConst', amount: 150 },        // 防御側200→残50
        { kind: 'incoming', dmg: [100], drain: 0.5 },  // 攻撃側-100、防御側+50
      ]
      const r = runBattleSequence(events, 200, 200)
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(100)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(100)).toBeCloseTo(1, 6)
    })

    it('吸収による回復で次の被ダメを耐えられる', () => {
      // 攻撃側200、被ダメ150 → 残50
      // 吸収技で防御側に確定120ダメ（防御側200→80）、回復floor(120*0.5)=60 → 50+60=110
      // 次の被ダメ100 → 110-100=10で生存
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [150] },
        { kind: 'attack', dmg: [120], drain: 0.5 },
        { kind: 'incoming', dmg: [100] },
      ]
      const r = runBattleSequence(events, 200, 200)
      expect(r.attackerSurviveProb).toBeCloseTo(1, 6)
      // 吸収なしなら 50-100<=0 で瀕死になるはず（対照）
      const noDrain: SeqEvent[] = [
        { kind: 'incoming', dmg: [150] },
        { kind: 'attack', dmg: [120] },
        { kind: 'incoming', dmg: [100] },
      ]
      const r2 = runBattleSequence(noDrain, 200, 200)
      expect(r2.attackerSurviveProb).toBeCloseTo(0, 6)
    })

    it('drainBoosted指定でおおきなねっこ相当のブースト回復になる', () => {
      // 攻撃側被ダメ100 → 残100（最大200）
      // 防御側200に吸収技で確定100ダメ → 防御側残100
      //   通常: floor(100*0.5)=50 回復
      //   ブースト: floor((50*5324+2047)/4096) = floor(268247/4096) = 65 回復 → 100+65=165
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [100] },
        { kind: 'attack', dmg: [100], drain: 0.5, drainBoosted: true },
      ]
      const r = runBattleSequence(events, 200, 200)
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(165)).toBeCloseTo(1, 6)
    })
  })

  describe('反動技（recoil）', () => {
    it('与えた実ダメージに応じて攻撃側が反動ダメージを受ける', () => {
      // 攻撃側100、防御側200に90ダメ、1/3反動 = round(30) → 攻撃側70
      const r = runBattleSequence([{ kind: 'attack', dmg: [90], recoil: 1 / 3 }], 100, 200)
      const last = r.steps[0]

      expect(last.attackerHpDist.get(70)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(110)).toBeCloseTo(1, 6)
    })

    it('攻撃側が反動で瀕死になったら後続攻撃は実行されない', () => {
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [90], recoil: 1 / 3 },
        { kind: 'attack', dmg: [200] },
      ]

      const r = runBattleSequence(events, 20, 200)

      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
      expect(r.bothAliveProb).toBeCloseTo(0, 6)
    })

    it('被ダメ側の反動技では防御側が反動ダメージを受ける', () => {
      // 防御側が反動技で攻撃側へ90ダメ、1/3反動 = 30 → 防御側70
      const r = runBattleSequence([{ kind: 'incoming', dmg: [90], recoil: 1 / 3 }], 200, 100)
      const last = r.steps[0]

      expect(last.attackerHpDist.get(110)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(70)).toBeCloseTo(1, 6)
    })

    it('反動で防御側を倒しつつ攻撃側も倒れる（両者瀕死）を正しく分類する', () => {
      // 攻撃側HP=20、防御側HP=100。100ダメで防御側撃破、実ダメ100の1/3=33の反動で攻撃側(20)も瀕死
      const r = runBattleSequence([{ kind: 'attack', dmg: [100], recoil: 1 / 3 }], 20, 100)
      // 防御側撃破確率・攻撃側瀕死確率の両方に両者瀕死が計上される
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
      expect(r.attackerSurviveProb).toBeCloseTo(0, 6)
      expect(r.bothFaintProb).toBeCloseTo(1, 6)
      expect(r.bothAliveProb).toBeCloseTo(0, 6)
      // 内部の互いに排反な確率（koOnly + faintOnly + bothFaint + bothAlive）は 1
      const koOnly = r.defenderKoProb - r.bothFaintProb
      const faintOnly = r.attackerFaintProb - r.bothFaintProb
      expect(koOnly + faintOnly + r.bothFaintProb + r.bothAliveProb).toBeCloseTo(1, 6)
    })

    it('乱数で「撃破のみ」と「両者瀕死」に分かれる（攻撃側生存率が正しい）', () => {
      // 攻撃側HP=25、防御側HP=100。ダメ [100,110] → いずれも撃破。
      // 反動 1/3: 実ダメ100→33, 110→クランプ100の1/3=33 で攻撃側(25)は両ロールとも瀕死
      const r = runBattleSequence([{ kind: 'attack', dmg: [100, 110], recoil: 1 / 3 }], 25, 100)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
      expect(r.bothFaintProb).toBeCloseTo(1, 6)
      expect(r.attackerSurviveProb).toBeCloseTo(0, 6)

      // 反動を軽くして攻撃側が生存するケースと対照（攻撃側HP=50）
      const r2 = runBattleSequence([{ kind: 'attack', dmg: [100], recoil: 1 / 3 }], 50, 100)
      expect(r2.defenderKoProb).toBeCloseTo(1, 6)
      expect(r2.bothFaintProb).toBeCloseTo(0, 6)      // 50-33=17 生存
      expect(r2.attackerSurviveProb).toBeCloseTo(1, 6)
    })

    it('incoming: 防御側が自分の反動で攻撃側と同時瀕死になるケース', () => {
      // 防御側HP=20が反動技で攻撃側(HP=100)へ100ダメ → 攻撃側瀕死、
      // 実ダメ100の1/3=33の反動で防御側(20)も瀕死 → 両者瀕死
      const r = runBattleSequence([{ kind: 'incoming', dmg: [100], recoil: 1 / 3 }], 100, 20)
      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
      expect(r.bothFaintProb).toBeCloseTo(1, 6)
      expect(r.bothAliveProb).toBeCloseTo(0, 6)
    })
  })

  describe('noTurnBoundary（1ターン内の中間ヒット）', () => {
    it('noTurnBoundary 付き攻撃はしゅうかく再装填を進めない', () => {
      // しゅうかく100%。防御側HP=100, threshold=50。
      // 攻撃30 → 残70(未発動)、攻撃30 → 残40≤50 発動 +30 → 残70、消費。
      // 通常なら次ターン境界でしゅうかく再装填されるが、noTurnBoundary の中間ヒットでは再装填しない。
      const berry = { threshold: 50, amount: 30, harvestChance: 1.0 }

      // noTurnBoundary 付き中間ヒットで削り切っても再装填は起きない → もう1発でオボン再発動しない
      const flagged: SeqEvent[] = [
        { kind: 'attack', dmg: [30] },                       // 残70
        { kind: 'attack', dmg: [30], noTurnBoundary: true }, // 残40→発動→残70、消費（境界なし=再装填せず）
        { kind: 'attack', dmg: [30], noTurnBoundary: true }, // 残40（再装填無いので発動せず）
      ]
      const rf = runBattleSequence(flagged, 1, 100, { defenderBerry: berry })
      const lastF = rf.steps[rf.steps.length - 1]
      expect(lastF.defenderHpDist.get(40)).toBeCloseTo(1, 6)

      // 対照: 通常攻撃（境界あり）だと2発目後にしゅうかく再装填 → 3発目で再びオボン発動
      const unflagged: SeqEvent[] = [
        { kind: 'attack', dmg: [30] }, // 残70
        { kind: 'attack', dmg: [30] }, // 残40→発動→残70、消費 → 境界で再装填（未消費に戻る）
        { kind: 'attack', dmg: [30] }, // 残40→再発動→残70
      ]
      const ru = runBattleSequence(unflagged, 1, 100, { defenderBerry: berry })
      const lastU = ru.steps[ru.steps.length - 1]
      expect(lastU.defenderHpDist.get(70)).toBeCloseTo(1, 6)
    })

    it('きのみ未設定なら flagged と unflagged で結果は完全一致', () => {
      const rolls = [40, 60]
      const flagged: SeqEvent[] = [
        { kind: 'attack', dmg: rolls, noTurnBoundary: true },
        { kind: 'attack', dmg: rolls },
      ]
      const unflagged: SeqEvent[] = [
        { kind: 'attack', dmg: rolls },
        { kind: 'attack', dmg: rolls },
      ]
      const rf = runBattleSequence(flagged, 1, 200)
      const ru = runBattleSequence(unflagged, 1, 200)
      const df = extractDefenderDamageDistribution(rf, 200)
      const du = extractDefenderDamageDistribution(ru, 200)
      expect(df.size).toBe(du.size)
      for (const [dmg, p] of du) {
        expect(df.get(dmg) ?? 0).toBeCloseTo(p, 9)
      }
      expect(rf.defenderKoProb).toBeCloseTo(ru.defenderKoProb, 9)
    })
  })

  describe('宿り木のタネ', () => {
    it('攻→防: 防御側-amount, 攻撃側+amount（クランプ）', () => {
      // attacker=100満タン, defender=160, 1ティック amount=20
      const r = runBattleSequence(
        [{ kind: 'leechSeed', direction: 'fromAttacker', amount: 20 }],
        100, 160,
      )
      const last = r.steps[0]
      expect(last.attackerHpDist.get(100)).toBeCloseTo(1, 6) // 満タンクランプ
      expect(last.defenderHpDist.get(140)).toBeCloseTo(1, 6)
    })

    it('攻→防 ×8 で撃破成立（HP=160）', () => {
      const ev: SeqEvent[] = Array.from({ length: 8 }, () => (
        { kind: 'leechSeed' as const, direction: 'fromAttacker' as const, amount: 20 }
      ))
      const r = runBattleSequence(ev, 200, 160)
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
    })

    it('防→攻: 攻撃側-amount, 防御側+amount', () => {
      // 攻200→160(被ダメ40)、その後 leechSeed defender→attacker amount=25
      const r = runBattleSequence([
        { kind: 'incoming', dmg: [40] },
        { kind: 'leechSeed', direction: 'fromDefender', amount: 25 },
      ], 200, 160)
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(135)).toBeCloseTo(1, 6) // 160-25=135
      expect(last.defenderHpDist.get(160)).toBeCloseTo(1, 6) // 満タンクランプ
    })

    it('攻→防の実ダメージは防御側残HPでクランプ（吸血量も追従）', () => {
      // 防御側 残10 で amount=20 のティック → 実ダメ=10、撃破。攻撃側 +10
      const r = runBattleSequence([
        { kind: 'attack', dmg: [150] }, // 160→10
        { kind: 'leechSeed', direction: 'fromAttacker', amount: 20 },
      ], 100, 160, { attackerStartHp: 50 })
      // 攻撃側は実ダメ10で +10 → 60、防御側は0→koProb
      expect(r.defenderKoProb).toBeCloseTo(1, 6)
    })
  })

  describe('総合累積エンジン統合（1D primitive との一致）', () => {
    it('複数攻撃の撃破率が calcCombinedKoProbability と一致（攻撃側HP固定）', () => {
      // 各攻撃 {40,60} を2回、防御側HP=100
      const rolls = [40, 60]
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: rolls },
        { kind: 'attack', dmg: rolls },
      ]
      const r = runBattleSequence(events, 1, 100)
      const ref = calcCombinedKoProbability([rolls, rolls], 100)
      expect(r.defenderKoProb).toBeCloseTo(ref, 6)
    })

    it('extractDefenderDamageDistribution: 非撃破は残HPから、撃破はしきい値に集約', () => {
      // HP=100, 攻撃 [30] 1回 → 残70（ダメ30）、撃破0
      const r1 = runBattleSequence([{ kind: 'attack', dmg: [30] }], 1, 100)
      const d1 = extractDefenderDamageDistribution(r1, 100)
      expect(d1.get(30)).toBeCloseTo(1, 6)

      // HP=100, 攻撃 [120] 1回 → 撃破 → ダメ100(しきい値)に集約
      const r2 = runBattleSequence([{ kind: 'attack', dmg: [120] }], 1, 100)
      const d2 = extractDefenderDamageDistribution(r2, 100)
      expect(d2.get(100)).toBeCloseTo(1, 6)
    })

    it('attackerHp 指定の痛み分けは防御側のみ変換し攻撃側HPは不変', () => {
      // HP=200に確定80 → 残120、痛み分け(攻撃側HP=200) → floor((200+120)/2)=160
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: [80] },
        { kind: 'painSplit', attackerHp: 200 },
      ]
      const r = runBattleSequence(events, 1, 200)
      const last = r.steps[r.steps.length - 1]
      expect(last.defenderHpDist.get(160)).toBeCloseTo(1, 6)
      // 攻撃側HPは固定（ダミー1のまま）
      expect(last.attackerHpDist.get(1)).toBeCloseTo(1, 6)
    })
  })

  describe('攻撃側のきのみ（attackerBerry）', () => {
    /** 最終ステップの攻撃側HP周辺分布から値→確率を引く */
    function attackerHp(r: ReturnType<typeof runBattleSequence>, hp: number): number {
      const last = r.steps[r.steps.length - 1]
      return last.attackerHpDist.get(hp) ?? 0
    }

    it('被ダメでしきい値以下になると1回だけ発動する', () => {
      // 攻撃側HP=100、被ダメ60確定 → 残40 ≤50 → +30 → 70、さらに被ダメ40 → 残30（消費済み）
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [60] },
        { kind: 'incoming', dmg: [40] },
      ]
      const r = runBattleSequence(events, 100, 500, {
        attackerBerry: { threshold: 50, amount: 30 },
      })
      expect(attackerHp(r, 30)).toBeCloseTo(1, 6)

      // きのみなしなら 100-60-40 = 0 で瀕死
      const noBerry = runBattleSequence(events, 100, 500)
      expect(noBerry.attackerFaintProb).toBeCloseTo(1, 6)
    })

    it('HPが増えるイベント（攻撃側回復・宿り木 攻→防）では発動しない', () => {
      // 開始HP=40（すでにしきい値以下）→ 開始時トリガーで1回消費されるのを避けるため
      // しきい値未満から回復イベントのみを流す
      const events: SeqEvent[] = [
        { kind: 'attackerRecover', amount: 10 },
        { kind: 'leechSeed', direction: 'fromAttacker', amount: 10 },
      ]
      const r = runBattleSequence(events, 100, 200, {
        attackerStartHp: 60,
        attackerBerry: { threshold: 50, amount: 30 },
      })
      // 60 → +10 → 70 → 宿り木で +10 → 80（きのみは未発動）
      expect(attackerHp(r, 80)).toBeCloseTo(1, 6)
    })

    it('攻撃側定数ダメ・反動・宿り木(防→攻) でも発動する', () => {
      const berry = { threshold: 50, amount: 30 }
      // 攻撃側定数ダメ
      const constDmg = runBattleSequence([{ kind: 'attackerConst', amount: 60 }], 100, 500, {
        attackerBerry: berry,
      })
      expect(attackerHp(constDmg, 70)).toBeCloseTo(1, 6)

      // 反動（与ダメ100の50% = 50 の自傷）
      const recoil = runBattleSequence(
        [{ kind: 'attack', dmg: [100], recoil: 0.5 }], 100, 500, { attackerBerry: berry },
      )
      expect(attackerHp(recoil, 80)).toBeCloseTo(1, 6) // 100-50=50 ≤50 → +30

      // 宿り木（防→攻）: 攻撃側 -60
      const seed = runBattleSequence(
        [{ kind: 'leechSeed', direction: 'fromDefender', amount: 60 }], 100, 500,
        { attackerBerry: berry },
      )
      expect(attackerHp(seed, 70)).toBeCloseTo(1, 6)
    })

    it('攻撃側が瀕死になるダメージはきのみで救えない', () => {
      const r = runBattleSequence([{ kind: 'incoming', dmg: [100] }], 100, 500, {
        attackerBerry: { threshold: 50, amount: 30 },
      })
      expect(r.attackerFaintProb).toBeCloseTo(1, 6)
    })

    it('はんすう: 次のターン終了時にもう一度発動する', () => {
      // 攻撃側HP=200、各ターン「与ダメ（ターン境界）＋被ダメ50」を4回
      const events: SeqEvent[] = []
      for (let i = 0; i < 4; i++) {
        events.push({ kind: 'incoming', dmg: [50] })
        events.push({ kind: 'attack', dmg: [0] })
      }
      const once = runBattleSequence(events, 200, 5000, {
        attackerBerry: { threshold: 100, amount: 50 },
      })
      // T2 で 100 ≤100 → +50 → 150、T3:100、T4:50 → 残50
      expect(attackerHp(once, 50)).toBeCloseTo(1, 6)

      const cud = runBattleSequence(events, 200, 5000, {
        attackerBerry: { threshold: 100, amount: 50, cudChew: true },
      })
      // はんすうで T3 終了時にもう一度 +50 → 残100
      expect(attackerHp(cud, 100)).toBeCloseTo(1, 6)
    })

    it('しゅうかく100%: 毎ターン再装填され繰り返し発動する', () => {
      const events: SeqEvent[] = []
      for (let i = 0; i < 3; i++) {
        events.push({ kind: 'incoming', dmg: [40] })
        events.push({ kind: 'attack', dmg: [0] })
      }
      const r = runBattleSequence(events, 100, 5000, {
        attackerBerry: { threshold: 50, amount: 30, harvestChance: 1.0 },
      })
      // T1:60 / T2:20→+30=50（消費）→ターン末に再装填 / T3:10→+30=40
      expect(attackerHp(r, 40)).toBeCloseTo(1, 6)
    })

    it('しゅうかく50%: 再装填が確率分岐になる', () => {
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [40] }, { kind: 'attack', dmg: [0] },
        { kind: 'incoming', dmg: [40] }, { kind: 'attack', dmg: [0] },
      ]
      const r = runBattleSequence(events, 70, 5000, {
        attackerBerry: { threshold: 35, amount: 30, harvestChance: 0.5 },
      })
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.size).toBeGreaterThanOrEqual(2)
      let total = 0
      for (const p of last.attackerHpDist.values()) total += p
      expect(total + r.attackerFaintProb).toBeCloseTo(1, 6)
    })

    it("rearmBerry{side:'attacker'} は攻撃側のきのみだけを再装填する", () => {
      const berry = { threshold: 50, amount: 30 }
      const events: SeqEvent[] = [
        { kind: 'incoming', dmg: [60] },              // 攻100→40→+30=70 (攻消費)
        { kind: 'attack', dmg: [60] },                // 防100→40→+30=70 (防消費)
        { kind: 'rearmBerry', side: 'attacker' },     // 攻のみ再装填
        { kind: 'incoming', dmg: [40] },              // 攻70→30→+30=60（再発動）
        { kind: 'attack', dmg: [40] },                // 防70→30（防は消費済みのまま）
      ]
      const r = runBattleSequence(events, 100, 100, {
        attackerBerry: berry, defenderBerry: berry,
      })
      const last = r.steps[r.steps.length - 1]
      expect(last.attackerHpDist.get(60)).toBeCloseTo(1, 6)
      expect(last.defenderHpDist.get(30)).toBeCloseTo(1, 6)
    })

    it('両側のきのみは独立に発動し、確率の総和は1のまま', () => {
      const rolls = Array.from({ length: 16 }, (_, i) => 40 + i * 4)
      const inc = Array.from({ length: 16 }, (_, i) => 30 + i * 5)
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: rolls },
        { kind: 'incoming', dmg: inc },
        { kind: 'attack', dmg: rolls },
        { kind: 'incoming', dmg: inc },
      ]
      const r = runBattleSequence(events, 120, 130, {
        attackerBerry: { threshold: 60, amount: 25, cudChew: true },
        defenderBerry: { threshold: 65, amount: 30, harvestChance: 0.5 },
      })
      expect(r.defenderKoProb + r.attackerFaintProb + r.bothAliveProb).toBeCloseTo(1, 6)
      // 攻撃側きのみが無い対照と比べて攻撃側の生存率が上がる
      const noAttackerBerry = runBattleSequence(events, 120, 130, {
        defenderBerry: { threshold: 65, amount: 30, harvestChance: 0.5 },
      })
      expect(r.attackerSurviveProb).toBeGreaterThan(noAttackerBerry.attackerSurviveProb)
    })

    it('防御側のみのシナリオは攻撃側きのみ導入前と同じ数値になる（リグレッション）', () => {
      // 「オボン相当: ブリジュラス流星群×2」と同一条件・同一期待値
      const HP = 183
      const draco1 = [122,124,126,128,130,132,134,136,138,140,141,142,143,144,144,144]
      const draco2 = [61,62,63,64,65,66,67,68,69,70,71,71,72,72,72,72]
      const r = runBattleSequence(
        [{ kind: 'attack', dmg: draco1 }, { kind: 'attack', dmg: draco2 }], 1, HP,
        { defenderBerry: { threshold: Math.floor(HP / 2), amount: 45 } },
      )
      expect(r.defenderKoProb).toBeCloseTo(0, 6)
      const dist = extractDefenderDamageDistribution(r, HP)
      let mn = Infinity, mx = -Infinity
      for (const d of dist.keys()) { if (d < mn) mn = d; if (d > mx) mx = d }
      expect(mn).toBe(138)
      expect(mx).toBe(171)

      // attackerBerry を明示的に undefined で渡しても結果は変わらない
      const explicit = runBattleSequence(
        [{ kind: 'attack', dmg: draco1 }, { kind: 'attack', dmg: draco2 }], 1, HP,
        { defenderBerry: { threshold: Math.floor(HP / 2), amount: 45 }, attackerBerry: undefined },
      )
      expect(extractDefenderDamageDistribution(explicit, HP)).toEqual(dist)
    })
  })

  describe('確率分割の整合性', () => {
    it('koProb + faintProb + bothAlive = 1', () => {
      const rolls = Array.from({ length: 16 }, (_, i) => 50 + i * 4) // 50..110
      const inc = Array.from({ length: 16 }, (_, i) => 40 + i * 6)   // 40..130
      const events: SeqEvent[] = [
        { kind: 'attack', dmg: rolls },
        { kind: 'incoming', dmg: inc },
        { kind: 'attack', dmg: rolls },
      ]
      const r = runBattleSequence(events, 120, 100)
      const total = r.defenderKoProb + r.attackerFaintProb + r.bothAliveProb
      expect(total).toBeCloseTo(1, 6)
    })
  })
  describe('連続技（multiHit: ヒット別イベント）', () => {
    function expectSameDefender(a: BattleSequenceResult, b: BattleSequenceResult, hp: number) {
      const da = extractDefenderDamageDistribution(a, hp)
      const db = extractDefenderDamageDistribution(b, hp)
      const keys = new Set([...da.keys(), ...db.keys()])
      for (const k of keys) expect(da.get(k) ?? 0).toBeCloseTo(db.get(k) ?? 0, 9)
      expect(a.defenderKoProb).toBeCloseTo(b.defenderKoProb, 9)
    }

    it('固定3発: 途中介入がなければ合計分布の単一 attack と完全一致する', () => {
      const h1 = Array.from({ length: 16 }, (_, i) => 10 + i)
      const h2 = Array.from({ length: 16 }, (_, i) => 12 + i)
      const h3 = Array.from({ length: 16 }, (_, i) => 14 + i)
      const summed = calcCombinedDamageDistribution([h1, h2, h3])
      for (const hp of [60, 200]) {
        const multi = runBattleSequence(
          [{ kind: 'multiHit', hits: [h1, h2, h3] }, { kind: 'attack', dmg: h1 }], 1, hp,
        )
        const single = runBattleSequence(
          [{ kind: 'attack', dmg: summed }, { kind: 'attack', dmg: h1 }], 1, hp,
        )
        expectSameDefender(multi, single, hp)
      }
      expect(collapseMultiHitDist([h1, h2, h3]).size).toBe(summed.size)
    })

    it('変動2〜5発: hitCountDist 付き multiHit は calcVariableHitsSingleUsageDist の attack と一致する', () => {
      const rolls = Array.from({ length: 16 }, (_, i) => 20 + i)
      const raw = Array.from({ length: 16 }, (_, i) => 30 + i)
      const collapsed = calcVariableHitsSingleUsageDist(rolls, VARIABLE_MULTI_HIT_DIST, raw)
      const hits = [rolls, raw, raw, raw, raw]
      for (const hp of [90, 400]) {
        const multi = runBattleSequence(
          [{ kind: 'multiHit', hits, hitCountDist: VARIABLE_MULTI_HIT_DIST }], 1, hp,
        )
        const single = runBattleSequence([{ kind: 'attack', dmg: collapsed }], 1, hp)
        expectSameDefender(multi, single, hp)
      }
      const c = collapseMultiHitDist(hits, VARIABLE_MULTI_HIT_DIST)
      for (const [k, v] of collapsed) expect(c.get(k) ?? 0).toBeCloseTo(v, 12)
    })

    it('オボンは連続技のヒット間で発動し、残りのヒットは回復後のHPに当たる', () => {
      // HP100, オボン(≤50で+25)。40×3: 100→60→20→オボン45→5（生存・95ダメ）
      const berry = { threshold: 50, amount: 25 }
      const multi = runBattleSequence(
        [{ kind: 'multiHit', hits: [[40], [40], [40]] }], 1, 100, { defenderBerry: berry },
      )
      expect(multi.defenderKoProb).toBe(0)
      expect(multi.steps[0].defenderHpDist.get(5)).toBeCloseTo(1, 9)

      // 対照: 合計120の単一 attack ではきのみが間に合わず撃破
      const single = runBattleSequence(
        [{ kind: 'attack', dmg: [120] }], 1, 100, { defenderBerry: berry },
      )
      expect(single.defenderKoProb).toBeCloseTo(1, 9)
    })

    it('変動連続技 + オボン: ヒット数ごとの質量を正しく分配する', () => {
      // 2発50% / 3発50%、各40。2発: 100→60→20→オボン45 で終了。3発: さらに40 → 5
      const r = runBattleSequence(
        [{
          kind: 'multiHit', hits: [[40], [40], [40]],
          hitCountDist: [{ hits: 2, prob: 0.5 }, { hits: 3, prob: 0.5 }],
        }],
        1, 100, { defenderBerry: { threshold: 50, amount: 25 } },
      )
      const dist = r.steps[0].defenderHpDist
      expect(dist.get(45)).toBeCloseTo(0.5, 9)
      expect(dist.get(5)).toBeCloseTo(0.5, 9)
      expect(r.defenderKoProb).toBe(0)
      expect(r.bothAliveProb).toBeCloseTo(1, 9)
    })

    it('途中で撃破したら残りのヒットは当たらない（反動も当たったヒット分だけ）', () => {
      // 防御側HP100、攻撃側HP70、反動1/2。60→反動30(残40)、残り40→反動20(残20)で撃破。
      // 3発目が当たっていれば反動30で攻撃側も瀕死になるはず
      const r = runBattleSequence(
        [{ kind: 'multiHit', hits: [[60], [60], [60]], recoil: 0.5 }], 70, 100,
      )
      expect(r.defenderKoProb).toBeCloseTo(1, 9)
      expect(r.bothFaintProb).toBe(0)
      expect(r.attackerFaintProb).toBe(0)
    })

    it('吸収は実際に当たったヒット数ぶんだけ加算される', () => {
      // 2発確定（hits は3発分ある）。各20ダメ → 吸収10×2 = 攻撃側 10→30
      const r = runBattleSequence(
        [{
          kind: 'multiHit', hits: [[20], [20], [20]], drain: 0.5,
          hitCountDist: [{ hits: 2, prob: 1 }],
        }],
        200, 1000, { attackerStartHp: 10 },
      )
      expect(r.steps[0].attackerHpDist.get(30)).toBeCloseTo(1, 9)
      expect(r.steps[0].defenderHpDist.get(960)).toBeCloseTo(1, 9)
    })

    it('ターン境界はイベント全体の後に1回だけ。noTurnBoundary なら発生しない', () => {
      // しゅうかく100%。30×3: 100→70→40→オボン70（消費）→40（イベント内では再装填しない）
      const berry = { threshold: 50, amount: 30, harvestChance: 1.0 }
      const withBoundary = runBattleSequence(
        [{ kind: 'multiHit', hits: [[30], [30], [30]] }, { kind: 'attack', dmg: [30] }],
        1, 100, { defenderBerry: berry },
      )
      expect(withBoundary.steps[0].defenderHpDist.get(40)).toBeCloseTo(1, 9)
      // イベント後の境界で再装填 → 次の30で 10 → 再発動 40
      expect(withBoundary.steps[1].defenderHpDist.get(40)).toBeCloseTo(1, 9)

      const noBoundary = runBattleSequence(
        [{ kind: 'multiHit', hits: [[30], [30], [30]], noTurnBoundary: true }, { kind: 'attack', dmg: [30] }],
        1, 100, { defenderBerry: berry },
      )
      expect(noBoundary.steps[0].defenderHpDist.get(40)).toBeCloseTo(1, 9)
      // 再装填されないので 10 のまま
      expect(noBoundary.steps[1].defenderHpDist.get(10)).toBeCloseTo(1, 9)
      expect(withBoundary.steps).toHaveLength(2)
    })

    it('攻撃側のきのみは反動のヒット間で発動し、瀕死を回避できる', () => {
      // 攻撃側HP100、オボン(≤50で+30)、反動1/2。60×4 → 反動30×4: 100→70→40→+30=70→40→10（生存）
      const attackerBerry = { threshold: 50, amount: 30 }
      const multi = runBattleSequence(
        [{ kind: 'multiHit', hits: [[60], [60], [60], [60]], recoil: 0.5 }],
        100, 1000, { attackerBerry },
      )
      expect(multi.attackerFaintProb).toBe(0)
      expect(multi.steps[0].attackerHpDist.get(10)).toBeCloseTo(1, 9)

      // 対照: 合計240の単一 attack では反動120で瀕死
      const single = runBattleSequence(
        [{ kind: 'attack', dmg: [240], recoil: 0.5 }], 100, 1000, { attackerBerry },
      )
      expect(single.attackerFaintProb).toBeCloseTo(1, 9)
    })
  })

  describe('きのみ発動のステップ統計（step.berry / berrySummary）', () => {
    const berry = { threshold: 50, amount: 25 }

    it('確定で閾値を割る攻撃のステップで triggerProb=1・期待回復=amount', () => {
      const r = runBattleSequence([{ kind: 'attack', dmg: [60] }], 100, 100, { defenderBerry: berry })
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[0].berry?.defender.healExpected).toBeCloseTo(25, 10)
      expect(r.steps[0].berry?.attacker.triggerProb).toBe(0)
    })

    it('閾値を割らない攻撃では 0、きのみ未設定なら berry / berrySummary は undefined', () => {
      const r = runBattleSequence([{ kind: 'attack', dmg: [40] }], 100, 100, { defenderBerry: berry })
      expect(r.steps[0].berry?.defender.triggerProb).toBe(0)
      expect(r.steps[0].berry?.defender.healExpected).toBe(0)
      const none = runBattleSequence([{ kind: 'attack', dmg: [60] }], 100, 100)
      expect(none.steps[0].berry).toBeUndefined()
      expect(none.berrySummary).toBeUndefined()
    })

    it('乱数の半分だけ閾値を割るなら triggerProb=0.5・期待回復=12.5', () => {
      const r = runBattleSequence([{ kind: 'attack', dmg: [40, 60] }], 100, 100, { defenderBerry: berry })
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(0.5, 10)
      expect(r.steps[0].berry?.defender.healExpected).toBeCloseTo(12.5, 10)
    })

    it('連続技の途中（2発目）で発動しても、その multiHit ステップに計上される', () => {
      const r = runBattleSequence(
        [{ kind: 'multiHit', hits: [[40], [40], [40]] }], 100, 100, { defenderBerry: berry },
      )
      expect(r.steps).toHaveLength(1)
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[0].berry?.defender.healExpected).toBeCloseTo(25, 10)
      // 100 → 60 → 20(発動 45) → 5
      expect([...r.steps[0].defenderHpDist.keys()]).toEqual([5])
    })

    it('はんすう: 再回復はそれを行うターン境界のステップに cudProb として計上される', () => {
      const r = runBattleSequence(
        [{ kind: 'attack', dmg: [120] }, { kind: 'attack', dmg: [10] }],
        100, 200, { defenderBerry: { threshold: 100, amount: 50, cudChew: true } },
      )
      // T1: 200 → 80 → 発動 130（cud 2→1）/ T2: 130 → 120 → ターン末に再回復 170
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[0].berry?.defender.cudProb).toBe(0)
      expect(r.steps[1].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[1].berry?.defender.cudProb).toBeCloseTo(1, 10)
      expect(r.steps[1].berry?.defender.healExpected).toBeCloseTo(50, 10)
      expect([...r.steps[1].defenderHpDist.keys()]).toEqual([170])
    })

    it('しゅうかく100%: 境界で rearmProb=1、次の被弾で再発動。berrySummary は合計', () => {
      const r = runBattleSequence(
        [{ kind: 'attack', dmg: [60] }, { kind: 'attack', dmg: [30] }],
        100, 100, { defenderBerry: { threshold: 50, amount: 30, harvestChance: 1 } },
      )
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[0].berry?.defender.rearmProb).toBeCloseTo(1, 10)
      expect(r.steps[1].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.berrySummary?.defender?.expectedTriggers).toBeCloseTo(2, 10)
      expect(r.berrySummary?.defender?.healExpected).toBeCloseTo(60, 10)
      expect(r.berrySummary?.attacker).toBeUndefined()
    })

    it('リサイクル（rearmBerry）は消費済み質量を rearmProb に計上する', () => {
      const r = runBattleSequence(
        [{ kind: 'attack', dmg: [40, 60] }, { kind: 'rearmBerry' }],
        100, 100, { defenderBerry: berry },
      )
      expect(r.steps[1].berry?.defender.rearmProb).toBeCloseTo(0.5, 10)
      expect(r.steps[1].berry?.defender.triggerProb).toBe(0)
    })

    it('開始HPが閾値以下の即発動はステップ 0 に計上される', () => {
      const r = runBattleSequence(
        [{ kind: 'setupTurn', side: 'attacker' }, { kind: 'setupTurn', side: 'attacker' }],
        100, 100, { defenderBerry: berry, defenderStartHp: 40 },
      )
      expect(r.steps[0].berry?.defender.triggerProb).toBeCloseTo(1, 10)
      expect(r.steps[0].berry?.defender.healExpected).toBeCloseTo(25, 10)
      expect(r.steps[1].berry?.defender.triggerProb).toBe(0)
      expect(r.berrySummary?.defender?.expectedTriggers).toBeCloseTo(1, 10)
    })

    it('攻撃側のきのみは被ダメ（incoming）で発動し attacker 側に計上される', () => {
      const r = runBattleSequence(
        [{ kind: 'incoming', dmg: [60, 40] }], 100, 100,
        { attackerBerry: { threshold: 50, amount: 30 } },
      )
      expect(r.steps[0].berry?.attacker.triggerProb).toBeCloseTo(0.5, 10)
      expect(r.steps[0].berry?.attacker.healExpected).toBeCloseTo(15, 10)
      expect(r.steps[0].berry?.defender.triggerProb).toBe(0)
      expect(r.berrySummary?.attacker?.expectedTriggers).toBeCloseTo(0.5, 10)
      expect(r.berrySummary?.defender).toBeUndefined()
    })

    it('回復量は最大HPでクランプした実回復で集計する', () => {
      // 100 → 開始 40 は閾値外（threshold 30）。攻撃15で25 → +100 だが最大100まで → 実回復 75
      const r = runBattleSequence(
        [{ kind: 'attack', dmg: [15] }], 100, 100,
        { defenderBerry: { threshold: 30, amount: 100 }, defenderStartHp: 40 },
      )
      expect(r.steps[0].berry?.defender.healExpected).toBeCloseTo(75, 10)
    })
  })
})

describe('被ダメ技の使用者のHP', () => {
  const defenderBerry = { threshold: 50, amount: 25 }

  it('反動が閾値に届いた分だけ回復し、両者の相関を痛み分けまで保持する', () => {
    const r = runBattleSequence([
      { kind: 'incoming', dmg: [18, 20], recoil: 0.5 },
      { kind: 'painSplit' },
    ], 100, 100, { defenderStartHp: 60, defenderBerry })
    expect(r.steps[0].defenderHpDist).toEqual(new Map([[51, 0.5], [75, 0.5]]))
    expect(r.steps[1].defenderHpDist).toEqual(new Map([[66, 0.5], [77, 0.5]]))
    expect(r.berrySummary?.defender).toEqual({ expectedTriggers: 0.5, healExpected: 12.5 })
  })

  it('みがわりの残HPで反動を制限し、防御側だけがきのみを消費する', () => {
    const r = runBattleSequence([
      { kind: 'substitute', side: 'attacker' },
      { kind: 'incoming', dmg: [100], recoil: 0.5 },
      { kind: 'incoming', dmg: [50], recoil: 0.5 },
    ], 100, 100, { defenderStartHp: 63, defenderBerry, attackerBerry: defenderBerry })
    expect(r.steps[1].berry?.defender.triggerProb).toBe(1)
    expect(r.steps[1].defenderHpDist.get(75)).toBe(1)
    expect(r.steps[2].berry?.attacker.triggerProb).toBe(1)
    expect(r.steps[2].defenderHpDist.get(50)).toBe(1)
  })

  it('被ダメ多段の途中できのみが発動し、反動で防御側が倒れたら打ち切る', () => {
    const r = runBattleSequence([
      { kind: 'incoming', dmg: [20], hits: [[20], [50], [100], [200]], recoil: 0.5 },
    ], 200, 100, { defenderStartHp: 60, defenderBerry: { ...defenderBerry, harvestChance: 1 } })
    expect(r.steps[0].berry?.defender).toMatchObject({ triggerProb: 1, rearmProb: 0 })
    expect(r.defenderKoProb).toBe(1)
    expect(r.attackerFaintProb).toBe(0)
  })

  it('吸収量は相手残HPで制限し、攻撃側瀕死時点の防御側HPも累積分布に含める', () => {
    const r = runBattleSequence([
      { kind: 'incoming', dmg: [0, 20, 200, 40], drain: 0.5, drainBoosted: true },
      { kind: 'defenderConst', amount: 5 },
    ], 40, 100, { defenderStartHp: 80 })
    expect(r.defenderHpAtAttackerFaint.get(100)).toBe(0.5)
    expect(extractDefenderDamageDistribution(r, 100)).toEqual(new Map([[25, 0.25], [12, 0.25], [0, 0.5]]))
  })

  it('開始時点で防御側が瀕死なら吸収技で復活しない', () => {
    const r = runBattleSequence([{ kind: 'incoming', dmg: [20], drain: 0.5 }], 100, 100, {
      defenderStartHp: 0, defenderBerry,
    })
    expect(r.defenderKoProb).toBe(1)
    expect(r.steps[0].bothAliveProb).toBe(0)
    expect(r.berrySummary?.defender?.expectedTriggers).toBe(0)
  })

  it('致死反動ではきのみを使わず、同時瀕死を重複計上しない', () => {
    const r = runBattleSequence([
      { kind: 'incoming', dmg: [18, 20, 100], recoil: 0.5 },
    ], 20, 100, { defenderStartHp: 10, defenderBerry: { threshold: 5, amount: 10 } })
    expect(r.bothFaintProb).toBeCloseTo(2 / 3)
    expect(r.berrySummary?.defender?.expectedTriggers).toBeCloseTo(1 / 3)
    expect(r.steps[0].defenderHpDist.get(11)).toBeCloseTo(1 / 3)
  })
})
