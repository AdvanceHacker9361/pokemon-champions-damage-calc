import { it, expect } from 'vitest'
import { calculate, Generations, Move, Pokemon, toID } from '@smogon/calc'
import { executeDamageCalculation } from '@/application/usecases/CalculateDamageUseCase'
import { MoveRepository } from '@/data/repositories/MoveRepository'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { createDefaultBattleField } from '@/domain/models/BattleField'
import { createSpDistribution } from '@/domain/models/StatPoints'

it('D19: ドラゴンハンマーの威力と全16ロールが Showdown と @smogon/calc に一致する', () => {
  const move = MoveRepository.findByName('ドラゴンハンマー')!
  const attacker = PokemonRepository.findByName('タケルライコ')!
  const defender = PokemonRepository.findByName('カビゴン')!
  const attackerSp = createSpDistribution({ atk: 32, spa: 32, spe: 2 })
  const defenderSp = createSpDistribution({ hp: 32, def: 17, spd: 17 })
  const neutral = { itemName: null, ranks: {}, status: null }

  const result = executeDamageCalculation({
    move,
    field: createDefaultBattleField(),
    attacker: {
      ...neutral, baseStats: attacker.baseStats, types: attacker.types, sp: attackerSp,
      abilityName: 'こだいかっせい', statNatures: { hp: 1, atk: 1.1, def: 1, spa: 0.9, spd: 1, spe: 1 },
    },
    defender: {
      ...neutral, baseStats: defender.baseStats, types: defender.types, sp: defenderSp,
      abilityName: 'めんえき',
    },
  })

  const champions = Generations.get(0)
  const gen9 = Generations.get(9)
  // Champions データにないタケルライコと、技の分類・タイプは Gen 9 から補う。
  const dragonHammer = gen9.moves.get(toID('Dragon Hammer'))!
  const referenceMove = new Move(champions, 'Dragon Hammer', {
    overrides: { category: dragonHammer.category, type: dragonHammer.type },
  })
  const reference = calculate(
    champions,
    new Pokemon(champions, 'Raging Bolt', {
      nature: 'Adamant', ability: 'Protosynthesis', evs: attackerSp,
      overrides: gen9.species.get(toID('Raging Bolt')),
    }),
    new Pokemon(champions, 'Snorlax', { nature: 'Hardy', ability: 'Immunity', evs: defenderSp }),
    referenceMove,
  )

  // Showdown 056e823 の Champions Custom Game で、非急所の乱数を 85〜100 に固定した台帳 D19。
  const showdownRolls = [76, 78, 79, 79, 81, 81, 82, 84, 84, 85, 85, 87, 88, 88, 90, 91]
  expect(move.power).toBe(100)
  expect(referenceMove.bp).toBe(100)
  expect(result).toMatchObject({ basePower: 100, min: 76, max: 91 })
  expect(reference.damage).toEqual(showdownRolls)
  expect(Array.from(result.rolls)).toEqual(showdownRolls)
})
