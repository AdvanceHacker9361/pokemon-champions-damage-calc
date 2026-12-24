import { create } from 'zustand'
import type { Weather, TerrainField } from '@/domain/models/Pokemon'

interface FieldStore {
  weather: Weather
  terrain: TerrainField
  isReflect: boolean
  isLightScreen: boolean
  isAuroraVeil: boolean
  isTrickRoom: boolean
  isAttackerTailwind: boolean
  isDefenderTailwind: boolean
  isGravity: boolean

  setWeather: (w: Weather) => void
  setTerrain: (t: TerrainField) => void
  setReflect: (v: boolean) => void
  setLightScreen: (v: boolean) => void
  setAuroraVeil: (v: boolean) => void
  setTrickRoom: (v: boolean) => void
  setAttackerTailwind: (v: boolean) => void
  setDefenderTailwind: (v: boolean) => void
  setGravity: (v: boolean) => void
}

export const useFieldStore = create<FieldStore>(set => ({
  weather: null,
  terrain: null,
  isReflect: false,
  isLightScreen: false,
  isAuroraVeil: false,
  isTrickRoom: false,
  isAttackerTailwind: false,
  isDefenderTailwind: false,
  isGravity: false,

  setWeather: (weather) => set({ weather }),
  setTerrain: (terrain) => set({ terrain }),
  setReflect: (isReflect) => set({ isReflect }),
  setLightScreen: (isLightScreen) => set({ isLightScreen }),
  setAuroraVeil: (isAuroraVeil) => set({ isAuroraVeil }),
  setTrickRoom: (isTrickRoom) => set({ isTrickRoom }),
  setAttackerTailwind: (isAttackerTailwind) => set({ isAttackerTailwind }),
  setDefenderTailwind: (isDefenderTailwind) => set({ isDefenderTailwind }),
  setGravity: (isGravity) => set({ isGravity }),
}))
