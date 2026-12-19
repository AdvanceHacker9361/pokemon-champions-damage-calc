import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { BAXCALIBUR_ID, METRONOME_MULTIPLIERS } from './panelConstants'
import {
  resolveFocusChargeVisibility,
  resolveTypeLossToggles,
  shouldShowGroundedToggle,
  type PanelLabel,
} from './panelConditions'

interface ConditionTogglesProps {
  store: PokemonStore
  label: PanelLabel
}

/** メトロノーム倍率・接地状態・タイプ変化・急所/じゅうでん・きょけんとつげき・きずなへんげの条件トグル群 */
export function ConditionToggles({ store, label }: ConditionTogglesProps) {
  const { showFocusEnergyToggle, showChargeToggle } = resolveFocusChargeVisibility(store, label)
  const typeLossToggles = resolveTypeLossToggles(store)

  return (
    <>
      {store.itemName === 'メトロノーム' && (
        <div>
          <label className="label block mb-1">メトロノーム</label>
          <div className="flex flex-wrap gap-1.5">
            {METRONOME_MULTIPLIERS.map(multiplier => (
              <button
                key={multiplier}
                type="button"
                onClick={() => store.setMetronomeMultiplier(multiplier)}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  store.metronomeMultiplier === multiplier
                    ? 'bg-accent-bg text-accent border-accent-border font-medium'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                ×{multiplier.toFixed(1)}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-fg-subtle mt-0.5">
            同じ技を連続使用した回数に応じて威力を補正
          </p>
        </div>
      )}

      {/* うちおとす（接地）: 防御側がひこうタイプ or 浮遊系特性のときのみ表示 */}
      {shouldShowGroundedToggle(store, label) && (
        <div>
          <label className="label block mb-1">接地状態</label>
          <button
            type="button"
            onClick={() => store.setGrounded(!store.grounded)}
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              store.grounded
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {store.grounded ? '✓ うちおとす（接地）' : 'うちおとす（接地）'}
          </button>
          <p className="text-[11px] text-fg-subtle mt-0.5">じめん技が当たるようになる</p>
        </div>
      )}

      {/* タイプ消失（はねやすめ・もえつきる・でんこうそうげき）: 該当タイプを持つ（または消失中の）ときだけ表示 */}
      {typeLossToggles.length > 0 && (
        <div>
          <label className="label block mb-1">タイプ変化</label>
          <div className="flex flex-wrap gap-1.5">
            {typeLossToggles.map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => store.setTypeLoss(t.key, !store[t.key])}
                title={t.title}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  store[t.key]
                    ? 'bg-accent-bg text-accent border-accent-border'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                {store[t.key] ? `✓ ${t.label}` : t.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-fg-subtle mt-0.5">
            技の効果で自分のタイプを失った状態（相性・タイプ一致・接地に反映）
          </p>
        </div>
      )}

      {/* きあいだめ + じゅうでん（攻撃側のみ。技または特性で状態を得られるときだけ表示） */}
      {label === '攻撃側' && (showFocusEnergyToggle || showChargeToggle) && (
        <div className="flex gap-3">
          {showFocusEnergyToggle && (
            <div>
              <label className="label block mb-1">急所ランク</label>
              <button
                type="button"
                onClick={() => store.setFocusEnergyActive(!store.focusEnergyActive)}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  store.focusEnergyActive
                    ? 'bg-accent-bg text-accent border-accent-border'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                {store.focusEnergyActive ? '✓ きあいだめ (+2)' : 'きあいだめ (+2)'}
              </button>
              <p className="text-[11px] text-fg-subtle mt-0.5">急所ランク+2</p>
            </div>
          )}
          {showChargeToggle && (
            <div>
              <label className="label block mb-1">じゅうでん</label>
              <button
                type="button"
                onClick={() => store.setChargeActive(!store.chargeActive)}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  store.chargeActive
                    ? 'bg-accent-bg text-accent border-accent-border'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                {store.chargeActive ? '✓ じゅうでん (×2)' : 'じゅうでん (×2)'}
              </button>
              <p className="text-[11px] text-fg-subtle mt-0.5">電気技の威力×2</p>
            </div>
          )}
        </div>
      )}

      {/* きょけんとつげき後（セグレイブ専用・攻守どちらでも表示） */}
      {store.pokemonId === BAXCALIBUR_ID && (
        <div>
          <label className="label block mb-1">きょけんとつげき</label>
          <button
            type="button"
            onClick={() => store.setGlaiveRushVulnerable(!store.glaiveRushVulnerable)}
            title="使用後、次に自分が動くまで受けるダメージが2倍・相手の攻撃は必中"
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              store.glaiveRushVulnerable
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {store.glaiveRushVulnerable
              ? '✓ きょけんとつげき後（被ダメ2倍）'
              : 'きょけんとつげき後（被ダメ2倍）'}
          </button>
          <p className="text-[11px] text-fg-subtle mt-0.5">受けるダメージ2倍・相手の攻撃は必中</p>
        </div>
      )}

      {/* きずなへんげ発動後（基本特性で判定するためメガシンカ後も表示・攻守どちらでも表示） */}
      {store.abilityName === 'きずなへんげ' && (
        <div>
          <label className="label block mb-1">きずなへんげ</label>
          <button
            type="button"
            onClick={() => store.setBattleBondTriggered(!store.battleBondTriggered)}
            title="相手を技で倒した後。攻撃・特攻・素早さが 1 段階上昇（1 試合に 1 回）"
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              store.battleBondTriggered
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {store.battleBondTriggered
              ? '✓ きずなへんげ発動（A・C・S +1）'
              : 'きずなへんげ発動（A・C・S +1）'}
          </button>
        </div>
      )}
    </>
  )
}
