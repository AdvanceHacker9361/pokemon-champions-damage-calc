import { useEffect, useState } from 'react'
import { FLASH_FIRE, type PokemonStore } from '@/presentation/store/pokemonStore'
import { useStatCalc } from '@/presentation/hooks/useStatCalc'
import { PokemonSearch } from './PokemonSearch'
import { AbilitySelect } from './AbilitySelect'
import { ItemSelect } from './ItemSelect'
import { MegaToggle } from './MegaToggle'
import { PokemonTabsBar } from './PokemonTabsBar'
import { SpDistributionPanel } from './SpDistribution'
import { StatusToggle } from './StatusToggle'
import { ProteanTypePicker } from './ProteanTypePicker'
import { BuildLibraryModal } from './BuildLibraryModal'
import { MoveSlots } from '@/presentation/components/moves/MoveSlots'
import { TypeBadge } from '@/presentation/components/shared/Badge'
import { PokemonRepository } from '@/data/repositories/PokemonRepository'
import { isProteanLike } from '@/domain/calculators/DamageCalculator'
import { useBuildLibraryStore, BUILD_LIBRARY_MAX } from '@/presentation/store/buildLibraryStore'
import type { PokemonRecord } from '@/data/schemas/types'
import type { TypeName, StatKey } from '@/domain/models/Pokemon'

/** セグレイブ（きょけんとつげき使用者）の図鑑番号 */
const BAXCALIBUR_ID = 998
/** きあいだめ状態を得る技 */
const FOCUS_ENERGY_MOVE = 'きあいだめ'
/** じゅうでん状態を得る技 */
const CHARGE_MOVE = 'じゅうでん'
/** じゅうでん状態を自動で得る特性（でんきにかえる: 被弾時 / ふうりょくでんき: 風技被弾時） */
const CHARGE_GRANTING_ABILITIES = new Set(['でんきにかえる', 'ふうりょくでんき'])

interface PokemonPanelProps {
  store: PokemonStore
  label: '攻撃側' | '防御側'
  showMoves?: boolean
}

/**
 * フォルム切り替えコンポーネント（バトルスイッチ、マイティチェンジ等の2択トグル用）
 */
interface FormToggleProps {
  options: Array<{
    label: string
    active: boolean
    onClick: () => void
  }>
  description: string | React.ReactNode
}

function FormToggle({ options, description }: FormToggleProps) {
  return (
    <div>
      <label className="label block mb-1">フォルム</label>
      <div className="flex gap-1.5">
        {options.map((opt, idx) => (
          <button
            key={idx}
            type="button"
            onClick={opt.onClick}
            className={`text-xs px-2 py-0.5 rounded border transition-colors ${
              opt.active
                ? 'bg-accent-bg text-accent border-accent-border'
                : 'text-fg-muted border-edge hover:bg-surface-3'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-fg-subtle mt-0.5">{description}</p>
    </div>
  )
}

/** 手動トグルが必要な条件付き特性。key=特性名、value=表示する条件ラベル */
const ACTIVATABLE_ABILITIES: Record<string, string> = {
  'げきりゅう':   'HP1/3以下',
  'もうか':       'HP1/3以下',
  'しんりょく':   'HP1/3以下',
  'むしのしらせ': 'HP1/3以下',
  'マルチスケイル':   'HP満タン',
  'ファントムガード':  'HP満タン',
  'へんげんじざい':   'タイプ変換',
  'リベロ':           'タイプ変換',
  'はりこみ':         '交代直後の相手',
  'もらいび':         'ほのお技を受けた後',
  'こだいかっせい':   '発動中（晴れ/ブーストエナジーでも自動）',
  'クォークチャージ': '発動中（エレキ/ブーストエナジーでも自動）',
  'ばけのかわ':   'ばけのかわ有効',
  // Champions 仕様: 接触技が まもる を貫通して ×0.25 で当たる（既定オフ）
  'かんつうドリル':   'まもる貫通（接触技 ×0.25）',
  'ふかしのこぶし':   'まもる貫通（接触技 ×0.25）',
}

const METRONOME_MULTIPLIERS = [1, 1.2, 1.4, 1.6, 1.8, 2] as const

export function PokemonPanel({ store, label, showMoves = false }: PokemonPanelProps) {
  const [showDefenderMoves, setShowDefenderMoves] = useState(false)
  const [showRegisterForm, setShowRegisterForm] = useState(false)
  const [nicknameDraft, setNicknameDraft] = useState('')
  const [registerError, setRegisterError] = useState<string | null>(null)
  const [registerSuccess, setRegisterSuccess] = useState(false)
  const [showLibrary, setShowLibrary] = useState(false)
  const computedStats = useStatCalc(store.baseStats, store.sp, store.statNatures, store.ranks)
  const side: 'attacker' | 'defender' = label === '攻撃側' ? 'attacker' : 'defender'
  const defenderMoveNames = store.moves.filter((move): move is string => move !== null)
  const defenderMoveSummary =
    defenderMoveNames.length > 0
      ? `${defenderMoveNames.length}件: ${defenderMoveNames.slice(0, 2).join(' / ')}${defenderMoveNames.length > 2 ? ' ほか' : ''}`
      : '未設定'

  function handleSelectPokemon(pokemon: PokemonRecord) {
    store.setPokemon(pokemon.id)
  }

  const abilities = store.pokemonId
    ? (PokemonRepository.findById(store.pokemonId)?.abilities ?? [])
    : []

  // store.effectiveAbility はメガX/Y切り替え済みの正しい特性を保持している
  const megaAbility = store.isMega ? store.effectiveAbility : undefined

  const abilityConditionLabel = ACTIVATABLE_ABILITIES[store.effectiveAbility]

  // もらいびの「ほのお威力アップ状態」はメガシンカ後も続く（2026/12/2 調整）。
  // 元の特性がもらいびでメガの特性が別のときだけ、引き継ぎトグルを出す（状態源は flashFireBoosted 1 つ）
  const showFlashFireCarryToggle =
    store.isMega && store.abilityName === FLASH_FIRE && store.effectiveAbility !== FLASH_FIRE

  // きあいだめ / じゅうでん のトグルは、状態を得る手段（技・特性）があるときだけ表示する
  const hasMove = (name: string) => store.moves.includes(name)
  const showFocusEnergyToggle = label === '攻撃側' && hasMove(FOCUS_ENERGY_MOVE)
  const showChargeToggle =
    label === '攻撃側' &&
    (hasMove(CHARGE_MOVE) || CHARGE_GRANTING_ABILITIES.has(store.effectiveAbility))
  // タイプ消失トグル: 該当タイプを持っている、または既に消失中のときだけ出す
  const typeLossToggles = ([
    { key: 'roostActive', type: 'ひこう', label: 'はねやすめ中（ひこう消失）',
      title: 'そのターンの終わりまで ひこう タイプを失い、じめん技が当たる（ひこう単タイプは ノーマル になる）' },
    { key: 'burnedUp', type: 'ほのお', label: 'もえつきる後（ほのお消失）',
      title: '交代するまで ほのお タイプを失う（単タイプはタイプなし）。メガシンカで元に戻る' },
    { key: 'doubleShocked', type: 'でんき', label: 'でんこうそうげき後（でんき消失）',
      title: '交代するまで でんき タイプを失う（単タイプはタイプなし）。メガシンカで元に戻る' },
  ] as const).filter(t => store.pokemonId != null && (store[t.key] || store.types.includes(t.type)))
  // 手段がなくなったら（技を外した・特性を変えた）状態も解除し、隠れたまま補正が残らないようにする
  useEffect(() => {
    if (label !== '攻撃側') return
    if (!showFocusEnergyToggle && store.focusEnergyActive) store.setFocusEnergyActive(false)
    if (!showChargeToggle && store.chargeActive) store.setChargeActive(false)
  }, [label, showFocusEnergyToggle, showChargeToggle, store])

  function openRegisterForm() {
    setNicknameDraft(store.pokemonName)
    setRegisterError(null)
    setRegisterSuccess(false)
    setShowRegisterForm(true)
  }

  function handleRegisterConfirm() {
    const build = useBuildLibraryStore.getState().registerBuild(nicknameDraft, store)
    if (!build) {
      setRegisterError(`登録上限（${BUILD_LIBRARY_MAX}件）です`)
      return
    }
    setShowRegisterForm(false)
    setRegisterError(null)
    setRegisterSuccess(true)
    window.setTimeout(() => setRegisterSuccess(false), 2000)
  }

  function handleRegisterKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') handleRegisterConfirm()
    if (e.key === 'Escape') setShowRegisterForm(false)
  }

  return (
    <div className="panel space-y-4">
      {/* ヘッダー */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-fg-muted flex-shrink-0">{label}</h2>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          {store.pokemonId && (
            <>
              {store.types.map(t => <TypeBadge key={t} type={t as TypeName} />)}
              <MegaToggle
                isMega={store.isMega}
                canMega={store.canMega}
                availableMegas={store.availableMegas}
                megaKey={store.megaKey}
                onChange={store.setMega}
                onFormChange={store.setMegaForm}
              />
              <button
                type="button"
                onClick={openRegisterForm}
                className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3"
                title="現在の構成を個体として登録"
              >
                登録
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowLibrary(true)}
            className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3"
            title="登録済みの個体を開く"
          >
            個体
          </button>
        </div>
      </div>

      {/* ポケモンタブ（パネル幅いっぱいの独立行） */}
      <PokemonTabsBar side={side} />

      {/* 個体登録フォーム */}
      {showRegisterForm && (
        <div className="flex items-center gap-1.5 rounded border border-edge bg-surface-2 px-2 py-1.5">
          <input
            autoFocus
            type="text"
            value={nicknameDraft}
            onChange={e => setNicknameDraft(e.target.value)}
            onKeyDown={handleRegisterKeyDown}
            placeholder="ニックネーム"
            aria-label="登録するニックネーム"
            className="input-base flex-1 text-xs"
          />
          <button
            type="button"
            onClick={handleRegisterConfirm}
            className="text-xs px-2 py-0.5 rounded border transition-colors bg-accent-bg text-accent border-accent-border flex-shrink-0"
          >
            保存
          </button>
          <button
            type="button"
            onClick={() => setShowRegisterForm(false)}
            className="text-xs px-2 py-0.5 rounded border transition-colors text-fg-muted border-edge hover:bg-surface-3 flex-shrink-0"
          >
            キャンセル
          </button>
        </div>
      )}
      {registerError && <p className="text-[11px] text-danger-2">{registerError}</p>}
      {registerSuccess && <p className="text-[11px] text-accent">登録しました</p>}

      {showLibrary && (
        <BuildLibraryModal side={side} onClose={() => setShowLibrary(false)} />
      )}

      {/* ポケモン選択 */}
      <div>
        <label className="label block mb-1">ポケモン</label>
        <PokemonSearch
          value={store.pokemonName}
          onSelect={handleSelectPokemon}
          onClear={store.clearPokemonSelection}
          listenFocusShortcut={label === '攻撃側'}
          side={side}
        />
        {store.pokemonId && (
          <div className="flex gap-3 mt-1 text-xs text-fg-muted">
            {([['H', store.baseStats.hp], ['A', store.baseStats.atk], ['B', store.baseStats.def], ['C', store.baseStats.spa], ['D', store.baseStats.spd], ['S', store.baseStats.spe]] as [string, number][]).map(([label, val]) => (
              <span key={label}><span className="text-fg-subtle mr-0.5">{label}</span>{val}</span>
            ))}
          </div>
        )}
      </div>

      {store.pokemonId && (
        <>
          {/* SP配分 + ランク補正 + 性格（統合） */}
          <SpDistributionPanel
            sp={store.sp}
            stats={computedStats}
            onChangeSp={store.setSp}
            onSetPreset={store.setSpFull}
            ranks={store.ranks}
            onChangeRank={(stat: StatKey, rank: number) => store.setRank(stat, rank)}
            statNatures={store.statNatures}
            onChangeNature={(stat: StatKey, val: number) => store.setStatNature(stat, val)}
          />

          {/* 特性 */}
          <AbilitySelect
            value={store.abilityName}
            options={abilities}
            isMega={store.isMega}
            megaAbility={megaAbility}
            onChange={store.setAbility}
          />

          {/* 持ち物 */}
          <ItemSelect value={store.itemName} onChange={store.setItem} />

          {/* 状態異常 */}
          <StatusToggle value={store.status} onChange={store.setStatus} />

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
          {label === '防御側' &&
            (store.types.includes('ひこう') ||
              store.effectiveAbility === 'ふゆう' ||
              store.effectiveAbility === 'うなぎのぼり') && (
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

          {/* バトルスイッチ: シールド/ブレードフォルム切り替え */}
          {store.effectiveAbility === 'バトルスイッチ' && (
            <FormToggle
              options={[
                { label: 'シールドフォルム', active: !store.isBlade, onClick: () => store.setBlade(false) },
                { label: 'ブレードフォルム', active: store.isBlade, onClick: () => store.setBlade(true) },
              ]}
              description={store.isBlade ? '攻撃時（A・C↑ / B・D↓）' : '防御時（B・D↑ / A・C↓）'}
            />
          )}

          {/* マイティチェンジ: ナイーブ/マイティフォルム切り替え */}
          {store.effectiveAbility === 'マイティチェンジ' && (
            <FormToggle
              options={[
                { label: 'ナイーブフォルム', active: !store.isMighty, onClick: () => store.setMighty(false) },
                { label: 'マイティフォルム', active: store.isMighty, onClick: () => store.setMighty(true) },
              ]}
              description={store.isMighty ? '交代後（A160/B97/C106/D87）' : '交代前（A70/B72/C53/D62）'}
            />
          )}

          {/* そうだいしょう: 倒れた味方の数 */}
          {store.effectiveAbility === 'そうだいしょう' && (
            <div>
              <label className="label block mb-1">倒れた味方</label>
              <div className="flex gap-1.5">
                {([0, 1, 2] as const).map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => store.setSupremeOverlordBoost(v)}
                    className={`flex-1 text-xs px-2 py-0.5 rounded border transition-colors ${
                      store.supremeOverlordBoost === v
                        ? 'bg-accent-bg text-accent border-accent-border font-medium'
                        : 'text-fg-muted border-edge hover:bg-surface-3'
                    }`}
                  >
                    {v === 0 ? 'なし' : `×${(1 + v * 0.1).toFixed(1)}`}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-fg-subtle mt-0.5">
                {store.supremeOverlordBoost === 0
                  ? '補正なし'
                  : `A・C が ×${(1 + store.supremeOverlordBoost * 0.1).toFixed(1)} になります`}
              </p>
            </div>
          )}

          {/* 特性発動トグル（条件付き特性のみ表示） */}
          {abilityConditionLabel && (
            <div className="space-y-2">
              <div>
                <label className="label block mb-1">特性条件</label>
                <button
                  type="button"
                  onClick={() => store.setAbilityActivated(!store.abilityActivated)}
                  className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                    store.abilityActivated
                      ? 'bg-accent-bg text-accent border-accent-border'
                      : 'text-fg-muted border-edge hover:bg-surface-3'
                  }`}
                >
                  {store.abilityActivated
                    ? `✓ ${abilityConditionLabel}`
                    : abilityConditionLabel}
                </button>
              </div>
              {/* へんげんじざい / リベロ: 発動中かつ防御側（または攻撃側でタイプ選択を指定する場合）にタイプピッカーを表示 */}
              {isProteanLike(store.effectiveAbility) && store.abilityActivated && label === '防御側' && (
                <ProteanTypePicker
                  value={store.proteanType}
                  onChange={store.setProteanType}
                />
              )}
              {/* へんげんじざい / リベロ: 攻撃側はSTAB可変トグル（なし / 1.5倍） */}
              {isProteanLike(store.effectiveAbility) && store.abilityActivated && label === '攻撃側' && (
                <div>
                  <label className="label block mb-1">タイプ一致補正</label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => store.setProteanStab(false)}
                      className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                        !store.proteanStab
                          ? 'bg-accent-bg text-accent border-accent-border'
                          : 'text-fg-muted border-edge hover:bg-surface-3'
                      }`}
                    >
                      なし
                    </button>
                    <button
                      type="button"
                      onClick={() => store.setProteanStab(true)}
                      className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                        store.proteanStab
                          ? 'bg-accent-bg text-accent border-accent-border'
                          : 'text-fg-muted border-edge hover:bg-surface-3'
                      }`}
                    >
                      ×1.5
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {showFlashFireCarryToggle && (
            <div>
              <label className="label block mb-1">メガシンカ前の特性</label>
              <button
                type="button"
                onClick={() => store.setFlashFireBoosted(!store.flashFireBoosted)}
                title="メガシンカ前に もらいび が発動していた場合、ほのお威力アップ状態はメガシンカ後も続く（2026/12/2 調整）"
                aria-pressed={store.flashFireBoosted}
                className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                  store.flashFireBoosted
                    ? 'bg-accent-bg text-accent border-accent-border'
                    : 'text-fg-muted border-edge hover:bg-surface-3'
                }`}
              >
                {store.flashFireBoosted
                  ? '✓ もらいび発動済み（ほのお×1.5 引き継ぎ）'
                  : 'もらいび発動済み（ほのお×1.5 引き継ぎ）'}
              </button>
            </div>
          )}

          {/* 技（攻撃側のみ） */}
          {showMoves && label === '攻撃側' && (
            <MoveSlots
              moves={store.moves}
              setMove={store.setMove}
              movePowers={store.movePowers}
              setMovePower={store.setMovePower}
              side="attacker"
              maxHP={computedStats.hp}
            />
          )}

          {/* 攻撃側被ダメ用の技（防御側のみ） */}
          {label === '防御側' && (
            <div className="rounded border border-edge bg-surface-2">
              <button
                type="button"
                onClick={() => setShowDefenderMoves(!showDefenderMoves)}
                aria-expanded={showDefenderMoves}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 text-left transition-colors hover:bg-surface-3"
              >
                <span>
                  <span className="label block">攻撃側被ダメ用の技</span>
                  <span className="text-[11px] text-fg-subtle">{defenderMoveSummary}</span>
                </span>
                <span className="text-xs text-fg-muted whitespace-nowrap">
                  {showDefenderMoves ? '閉じる' : '設定'}
                </span>
              </button>
              {showDefenderMoves && (
                <div className="border-t border-edge px-2 py-2">
                  <MoveSlots
                    moves={store.moves}
                    setMove={store.setMove}
                    movePowers={store.movePowers}
                    setMovePower={store.setMovePower}
                    side="defender"
                    maxHP={computedStats.hp}
                  />
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
