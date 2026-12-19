
/** 五捨五超入（pokeRound）: 小数部が0.5を超えるときだけ切り上げる */
export function pokeRound(n: number): number {
  return Math.floor(n) + (n - Math.floor(n) > 0.5 ? 1 : 0)
}

/**
 * 4096 分率の補正値（例: いのちのたま 5324/4096）を Showdown `battle.modify` と同じ丸めで掛ける。
 * `tr((tr(value * modifier) + 2048 - 1) / 4096)`（＝五捨五超入）
 */
export function applyModifier4096(value: number, modifier: number): number {
  return Math.floor((Math.floor(value * modifier) + 2047) / 4096)
}

/**
 * 4096 分率の補正値を Showdown `chainModify` / @smogon/calc `chainMods` と同じ手順で連結する。
 * `M = (M × mod + 2048) >> 12`（4096 は無補正なので飛ばす）。
 * 段階（威力・攻撃・防御・最終）ごとに 1 回だけ連結し、結果を `applyModifier4096` で 1 回だけ掛ける
 */
export function chainModifiers(mods: readonly number[]): number {
  let m = 4096
  for (const mod of mods) {
    if (mod !== 4096) m = Math.floor((m * mod + 2048) / 4096)
  }
  return m
}
