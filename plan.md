# Damage Progression UI/UX Plan

## Context

- Project: Pokemon Champions Damage Calculator.
- Current app version: V3.14.1.
- Current focus: critical-hit defense rank handling fix after V3.14.0 progression updates.
- The user found the `イベント追加` -> `即時HP` group hard to use.
- Desired direction: move one-off HP adjustment affordances into `背景効果`, support both attacker and defender, and make regeneration recovery presets easier to access.

## Design Direction

- Keep `イベント時系列` focused on actions where order matters:
  - attack entries from `+ 加算`
  - incoming damage
  - pain split
  - berry re-arm
  - leech seed ticks
- Move broad one-off HP adjustment into `背景効果`.
- Rename `即時HP` to a clearer concept: `HP直接補正`.
- Add side-specific background controls:
  - attacker damage/recovery
  - defender damage/recovery
- Add `再生回復` presets for both sides:
  - `1/3`
  - `1/2`
  - `2/3`

## Implementation Notes

- Preserve existing defender-only background fields for compatibility:
  - `constDmg`
  - `constRec`
  - `constRecBerry`
  - `poisonTurns`
- Add new explicit HP adjustment fields rather than repurposing existing passive/berry fields.
- Update tab snapshot persistence so new fields survive tab switching and reload.
- Update battle sequence calculation so attacker-side HP adjustment enables sequence output.
- Update accumulated damage calculation so defender-side direct HP adjustment affects defender KO summary.
- Keep old timeline event kinds renderable for saved states, but remove their primary add buttons from `イベント追加`.

## Verification

- Run TypeScript typecheck.
- Run lint.
- Run targeted tests, then full tests if time permits.
- Use the in-app Browser to inspect the damage progression panel after changes.

## Current Status

- Added side-specific `HP直接補正` controls under `背景効果`.
- Added `再生回復` preset buttons for `1/3`, `1/2`, and `2/3` recovery.
- Removed the primary `即時HP` add buttons from `イベント追加`.
- Kept old direct HP timeline event rendering for saved session compatibility.
- Added store fields, tab snapshot persistence, accumulated damage integration, battle sequence integration, and export text support.
- Added focused progression store tests for direct HP adjustments and snapshot restore behavior.
- Renamed turn progression `被ダメ` UI labels to `攻撃側被ダメ`.
- Fixed a post-V3.12.1 battle sequence output issue where attacker-only faint outcomes were tracked internally but missing from the final summary display.

## 2026-06-16 UI/UX Polish Follow-Up

### User Request

- Implement the previously deferred next candidates:
  - tab operation improvements
  - Pokemon search improvements
  - SP cap warning feedback
  - move metadata chips
- Merge the completed work to production.

### Implemented Scope

- Session tabs:
  - Added proper `tablist` / `tab` semantics.
  - Added keyboard navigation: ArrowLeft/ArrowRight, Home/End, Enter/Space, F2, Delete/Backspace, ContextMenu/Shift+F10.
  - Added focus restoration after create, duplicate, close, and switch operations.
  - Added per-tab `...` menu for touch users.
  - Added menu actions for rename, duplicate, move left, move right, and close.
  - Preserved existing drag-and-drop reorder behavior.
- Pokemon search:
  - Added debounce-aware `isSearching` and `searchedQuery` state to avoid stale no-results flicker.
  - Added loading and no-results rows.
  - Added Escape handling even when no results are shown.
  - Added IME-safe Enter handling.
  - Added query clear behavior.
  - Added non-destructive selected Pokemon clear via `clearPokemonSelection`, instead of full panel `reset`.
- SP feedback:
  - Kept existing store validation as the source of truth: `setSp` still rejects totals over `SP_MAX_TOTAL`.
  - Added UI feedback when an attempted SP increase is blocked by the total cap.
  - Added `残0` / remaining-increment hints and a short warning message.
  - Improved defensive over-cap wording in the SP total row.
- Move chips:
  - Added `MoveMetaChips`.
  - Displayed type, category, power, and multi-hit metadata in move search results and selected move slots.
  - Supports power options (`60/120`), escalating powers (`20→40→60`), fixed hits, and variable hits.

### Changed Files

- `src/presentation/components/session/SessionTabsBar.tsx`
- `src/presentation/components/pokemon/PokemonSearch.tsx`
- `src/presentation/hooks/usePokemonSearch.ts`
- `src/presentation/store/pokemonStore.ts`
- `src/presentation/components/pokemon/PokemonPanel.tsx`
- `src/presentation/components/pokemon/SpSlider.tsx`
- `src/presentation/components/pokemon/SpDistribution.tsx`
- `src/presentation/components/moves/MoveMetaChips.tsx`
- `src/presentation/components/moves/MoveSelect.tsx`
- `src/presentation/components/moves/MoveSlots.tsx`

### Validation

- Local checks:
  - `npm run build`
  - `npm run lint`
  - `npm test -- --run` (164 tests passed)
- Browser QA:
  - Local URL: `http://127.0.0.1:5174/pokemon-champions-damage-calc/`
  - Verified tab create/focus, keyboard tab navigation, tab menu, duplicate action.
  - Verified Pokemon search no-results and query clear.
  - Verified selected Pokemon clear does not full-reset the panel.
  - Verified SP cap warning appears when an over-cap increase is attempted.
  - Verified move chips render in selected move slots.
  - Verified 390px mobile width has no full-page horizontal overflow and the tab menu stays within the viewport.

### GitHub / Production

- Work branch: `codex/ui-polish-tabs-search-sp-moves`
- Local commit: `d332419 Improve tabs search SP feedback and move chips`
- PR: `https://github.com/AdvanceHacker9361/pokemon-champions-damage-calc/pull/62`
- Merge method: squash merge
- main merge commit: `fe6df45aafcb93d7abfee83cd1eb54a922d7872a`
- Merged at: `2026-06-16T08:39:28Z`
- GitHub Actions after merge:
  - `CI`: success
  - `Deploy to GitHub Pages`: success
- Production URL remains:
  - `https://advancehacker9361.github.io/pokemon-champions-damage-calc/`

### Notes For Next Session

- The app version was bumped to `v3.12.3` after the UI polish pass.
- GitHub Actions emitted Node.js 20 deprecation warnings for GitHub-hosted actions, but checks and Pages deployment succeeded.
- Local branch after merge remained `codex/ui-polish-tabs-search-sp-moves`.
- Untracked local files were intentionally left untouched:
  - `.codex-remote-attachments/`
  - `.codex/`
  - `AGENTS.md`
  - `pokemon-champions-data-completeness-strategy.md`
  - `src/data/raw/`
  - `乱数幅の変更（Champions固有仕様）.md`

## 2026-06-17 Reg.M-B Metronome Item Support

### User Request

- Reg.M-B leak/update context indicates `メトロノーム` is likely relevant for implementation.
- Confirm the item behavior and implement it as a manual damage multiplier.
- When the held item is `メトロノーム`, show `×1.0`, `×1.2`, `×1.4`, `×1.6`, `×1.8`, and `×2.0` buttons below the `持ち物` / `状態異常` area.
- Deploy the completed update to production.

### Confirmed Spec

- Metronome held item boosts the power of a move used consecutively by the holder.
- From Generation V onward, each previous consecutive successful use adds 20% power, capped at +100%.
- Manual calculator states map to:
  - first use: `×1.0`
  - second use: `×1.2`
  - third use: `×1.4`
  - fourth use: `×1.6`
  - fifth use: `×1.8`
  - sixth and later use: `×2.0`

### Implemented Scope

- Added `metronomeMultiplier` to `PokemonStore`, defaulting to `1`.
- Reset `metronomeMultiplier` to `1` when the held item is changed away from `メトロノーム`.
- Added `setMetronomeMultiplier`, clamped to the safe range `1.0` through `2.0`.
- Added conditional UI in `PokemonPanel`:
  - shown only when `store.itemName === 'メトロノーム'`
  - placed directly below `状態異常`
  - uses the existing compact segmented-button visual language.
- Passed the multiplier through:
  - `CalculateDamageUseCase`
  - `CalculateMoveResultsUseCase`
  - `useDamageCalc`
  - `useBattleSequence`
  - tab snapshots via `sessionSnapshot`
  - attack/defense swapping via `Calculator.swapStores`
- Applied the multiplier in `DamageCalculator.resolvePower` only when `attackerItem === 'メトロノーム'`.
- Added regression tests verifying:
  - `メトロノーム` with `×2.0` equals doubled base power.
  - the multiplier is ignored when the held item is not `メトロノーム`.

### Validation

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/domain/DamageCalculator.test.ts`
- `npm run build`

### Notes

- `items.json` already contained `メトロノーム`, so no item data addition was needed.
- The multiplier is modeled as manual state rather than automatic turn counting, matching the app's current approach for conditional battle context.

## 2026-06-17 Reg.M-B New Mega Pokemon And Ability Support

### User Request

- Reg.M-B formally started, so add newly unlocked Mega Pokemon data to the working implementation.
- First implementation pass should prioritize Japanese name, type, base stats, and weight.
- After that, confirmed new Mega abilities should be reflected where they affect the calculator.

### Implemented Pokemon Data

- Added or connected Reg.M-B Mega evolution data for:
  - `メガシビルドン`
  - `メガガメノデス`
  - `メガドラミドロ`
  - `メガタイレーツ`
- Added base Pokemon records / Mega evolution keys needed for lookup:
  - `ムシャーナ`
  - `ガメノデス`
  - `シビルドン`
  - `ドラミドロ`
  - `タイレーツ`
- Updated confirmed weights for newly listed Mega forms including:
  - `メガライチュウX`
  - `メガライチュウY`
  - `メガムクホーク`
  - `メガペンドラー`
  - `メガズルズキン`
  - `メガカエンジシ`
  - `メガカラマネロ`

### Implemented Ability Data

- `メガシビルドン`: `うなぎのぼり`
  - Added as a new ability record.
  - Treated as `ふゆう`-like Ground immunity for damage calculation.
  - Defense-side `うちおとす（接地）` toggle is shown for this ability.
  - The post-KO highest-stat boost is not automated because the calculator does not currently model KO-triggered turn progression.
- `メガガメノデス`: `かたいツメ`
  - Existing contact-move 1.3x damage logic applies automatically.
- `メガドラミドロ`: `さいせいりょく`
  - Data-only for now; switching recovery does not directly affect single-hit damage calculation.
- `メガタイレーツ`: `まけんき`
  - Data-only for now; stat drop reaction is represented by manual rank controls when needed.
- `メガカエンジシ`: `ほのおのたてがみ`
  - Added as a new ability record.
  - Implemented as Fire-type move damage 1.5x.
- Deployment integrity fix:
  - Normalized legacy `Forewarn` ability data to Japanese `よちむ`.
  - This keeps `スリープ`, `スリーパー`, and newly added `ムシャーナ` aligned with `abilities.json`.

### Changed Files

- `src/data/json/pokemon.json`
- `src/data/json/pokemon-mega.json`
- `src/data/json/abilities.json`
- `src/domain/calculators/DamageCalculator.ts`
- `src/presentation/components/pokemon/PokemonPanel.tsx`
- `tests/domain/DamageCalculator.test.ts`

### Validation

- `npm run typecheck`
- `npm test -- --run tests/domain/DamageCalculator.test.ts` (41 tests passed)
- `npm run build`

### Deployment Notes

- Include UTF-8 preservation files from the previous debug context:
  - `.editorconfig`
  - `.gitattributes`
  - `debug.md`
- Do not include local-only work artifacts:
  - `.codex-remote-attachments/`
  - `.codex/`
  - `src/data/raw/`
  - `pokemon-champions-data-completeness-strategy.md`
  - `乱数幅の変更（Champions固有仕様）.md`

## 2026-06-17 V3.13.0 Mega Scolipede Ability Fix

### User Request

- Correct `メガペンドラー`.
- Confirmed ability:
  - `シェルアーマー`
  - Opponent attacks cannot land critical hits.
- After the fix, bump app version to `V3.13.0` and deploy to production.

### Implemented Scope

- Updated `メガペンドラー` ability from `かそく` to `シェルアーマー`.
- Added critical-hit blocking in `DamageCalculator` for:
  - `シェルアーマー`
  - `カブトアーマー`
- Critical-hit blocking also keeps screen damage reduction active, because the attack is treated as non-critical.
- Added regression coverage verifying that `シェルアーマー` makes forced critical damage equal normal damage.
- Updated package version from `3.12.3` to `3.13.0`.

### Validation Plan

- JSON parse check for Pokemon / Mega / ability data.
- `npm run typecheck`
- `npm test -- --run tests/data/data-integrity.test.ts tests/domain/DamageCalculator.test.ts`
- `npm run build`

## 2026-06-18 Ordered HP Corrections And Electro Shot

### User Request

- Confirm the notebook-side implementation state and integrate the useful parts only.
- Add timeline-aware constant damage/recovery handling so background-style effects can be inserted between attack events in the actual operation order.
- Add `エレクトロビーム` / `Electro Shot`.

### Implemented Scope

- Added ordered HP correction events to the attack/defense progression timeline:
  - defender constant damage
  - defender recovery
  - attacker constant damage
  - attacker recovery
- Added quick insert controls after attack and incoming-attack events so constant damage/recovery can be placed exactly between attacks.
- Extended `progressionStore` and sequence calculation to preserve event ordering for manual HP corrections.
- Added `エレクトロビーム` / `Electro Shot`:
  - Type: Electric
  - Category: Special
  - Power: 130
  - Accuracy: 100
  - PP: 12
  - Self effect represented as a manual `C+1` button through `selfStatDrop: { stat: "spa", stages: 1 }`.
- Added Japanese i18n entry for `electro shot`.

### Deployment Notes

- Production `main` already includes this work.
- Commit on `main`: `d21872c Add Electro Shot and ordered HP corrections`.
- This commit was kept as the base for the subsequent V3.14.0 cleanup instead of duplicating the same notebook-side work.

## 2026-06-18 V3.14.0 Progression Effect Cleanup

### User Decision

- Adopt the following MECE structure for damage/recovery modifiers:
  - `イベント時系列`: the only ordered input that affects actual calculation.
  - `背景効果欄`: presets for common effects such as leftovers, poison, bad poison, and sand-style constants.
  - `HP補正`: arbitrary manual timeline event.
  - `きのみ条件回復`: a special HP-threshold auto rule.
  - `最終HP補正`: abolished.
- Reasoning:
  - Final corrections no longer had a clear role once the timeline became the single source of ordered calculation truth.
  - Keeping final correction would create duplicate concepts and make HP movement harder to audit.

### Implemented Scope

- Removed final HP correction from the application:
  - Removed final direct correction UI from `DamageProgressionPanel`.
  - Removed final correction state from `progressionStore`.
  - Removed snapshot/restore plumbing for final correction fields.
  - Removed final correction application from accumulated and sequence damage calculations.
  - Removed final correction text from accumulated export output.
- Reorganized background effects into presets:
  - Background panel is now `背景効果プリセット`.
  - Preset values do not affect calculation directly.
  - Pressing `イベントへ移動` converts preset values into ordered timeline events and clears the preset input.
  - Background-origin events carry metadata such as `source: "background"` and show a `背景` badge.
- Preserved berry conditional recovery as a special threshold rule:
  - `オボンのみ`
  - confusion berries
  - `はんすう`
  - `しゅうかく` / `ものひろい`
- Updated progression store tests for the removed final correction fields and new event-centered behavior.

### Validation

- `npm run typecheck`
- `npm run lint`
- `npm test -- --run` (182 tests passed)
- `npm run build`

### Deployment

- Version updated to `3.14.0`.
- Commit on `main`: `2cf14a8 Release V3.14.0 progression effect cleanup`.
- Pushed to `origin/main`.
- GitHub Actions results:
  - CI run `27752133250`: success
  - GitHub Pages deploy run `27752133211`: success
- Production URL:
  - `https://advancehacker9361.github.io/pokemon-champions-damage-calc/`

### Current Working Tree Notes

- Local branch:
  - `codex/electro-shot-progression-hp`
- Current HEAD:
  - `2cf14a8 Release V3.14.0 progression effect cleanup`
- `origin/main` is also at `2cf14a8`, so production is current through V3.14.0.
- The local feature branch is ahead/behind its own remote branch because the production-ready history was rebased and pushed to `main`.
- Local untracked files were intentionally left untouched:
  - `.codex-remote-attachments/`
  - `.codex/`
  - `AGENTS.md`
  - `pokemon-champions-data-completeness-strategy.md`
  - `src/data/raw/`
  - `乱数幅の変更（Champions固有仕様）.md`

## 2026-06-21 Setup Turn Events For Battle Progression

### User Request

- Add a turn branch for non-damaging support/setup moves in the attack-defense simulation.
- Current issue:
  - When ranks are changed in advance to represent setup moves, the simulator has no explicit turn for that setup action.
  - As a result, the damage change can appear within the same sequence step instead of after a consumed setup turn.

### Implemented Scope

- Added a new timeline event:
  - `setupTurn`
  - `side: "attacker" | "defender"`
  - optional free-text `label`
- `setupTurn` represents a non-damaging support/setup move turn:
  - It does not change attacker or defender HP.
  - It is recorded as a normal battle-sequence step.
  - It counts as a turn boundary for turn-end mechanics.
- Battle sequence engine changes:
  - `BattleSequenceCalc.SeqEvent` now supports `setupTurn`.
  - `runBattleSequence()` passes HP through unchanged for setup turns.
  - `はんすう` and `しゅうかく/ものひろい` turn-end processing now advances after both `attack` and `setupTurn` events.
- UI changes in `DamageProgressionPanel`:
  - Added `＋攻撃側補助`.
  - Added `＋防御側補助`.
  - Setup rows include a text input for an optional move name such as a boosting move.
  - Attack rows can insert `＋防補助` immediately after the attack.
  - Incoming-damage rows can insert `＋攻補助` immediately after the incoming attack.
- Hook/export integration:
  - `useBattleSequence()` converts progression setup events to sequence setup events.
  - `useAccumulatedDamage()` preserves setup turns so berry turn progression remains consistent.
  - `AccumExportButton` includes setup turns in copied text.
- Store integration:
  - `progressionStore.ProgressionEvent` includes `setupTurn`.
  - `hasSequenceImpact()` returns true when setup turns are present.

### Validation

- `npm run typecheck`
- `npm run lint`
- `npm test -- --run` (186 tests passed)
- `npm run build`

### Deployment

- Commit on `main`: `d307f43 Add setup turn events to battle progression`.
- Pushed to `origin/main`.
- GitHub Actions results:
  - CI run `27905778915`: success
  - GitHub Pages deploy run `27905778933`: success
- Production URL:
  - `https://advancehacker9361.github.io/pokemon-champions-damage-calc/`

### Working Tree Notes

- `plan.md` remains modified locally because this context update was requested after production deployment.
- Local untracked files remain intentionally untouched:
  - `.codex-remote-attachments/`
  - `.codex/`
  - `AGENTS.md`
  - `pokemon-champions-data-completeness-strategy.md`
  - `src/data/raw/`
  - `乱数幅の変更（Champions固有仕様）.md`

## 2026-06-21 Recoil Damage And Mega Timing For Battle Progression

### User Request

- Apply recoil damage from moves such as `ブレイブバード` and `フレアドライブ` to the attack-defense simulation.
- Keep `てっていこうせん` out of proportional recoil handling because it is a fixed self-damage rule based on original/max HP, not half of dealt damage.
- Add Mega Evolution timing to the attack-defense simulation:
  - Instead of forcing the entire simulation into either pre-Mega or post-Mega state, a side should use Mega stats only from the Mega Evolution event onward.

### Implemented Scope

- Move data/model:
  - Added `recoil?: number` to the move domain model and JSON schema.
  - Added proportional recoil rates to recoil moves:
    - `ウェーブタックル`: 1/3
    - `ウッドハンマー`: 1/3
    - `すてみタックル`: 1/3
    - `とっしん`: 1/4
    - `はめつのひかり`: 1/2
    - `フレアドライブ`: 1/3
    - `ブレイブバード`: 1/3
    - `ボルテッカー`: 1/3
    - `もろはのずつき`: 1/2
    - `ワイルドボルト`: 1/3
  - Added data-integrity checks so recoil flags and recoil rates cannot drift.
- Battle sequence recoil behavior:
  - `BattleSequenceCalc.SeqEvent` now supports recoil on both player attack events and incoming attack events.
  - Recoil is calculated from actual HP damage dealt to the target, clamped by remaining HP.
  - Recoil damage uses `Math.round(actualDamage * recoil)` with a minimum of 1.
  - `いしあたま` and `マジックガード` suppress proportional recoil in the sequence hook.
  - If recoil KOs the acting side before later actions, later actions are not evaluated in that branch.
- Mega Evolution timing:
  - Added a new progression event kind: `megaEvolve`.
  - `megaEvolve` can target either `attacker` or `defender` and stores the selected `megaKey`.
  - `megaEvolve` is a HP pass-through event and does not advance turn-end recovery/damage counters.
  - If a side has a Mega Evolution event in the sequence, that side's initial sequence state is forced to the base form even when the live panel is currently Mega.
  - From the Mega Evolution event onward, dynamic sequence calculations use the selected Mega form's stats, type, ability, and weight.
  - Existing saved attack rolls remain fixed at the point they were added, so the intended workflow is:
    - add pre-Mega attacks before the Mega event
    - insert the Mega event
    - switch the panel to Mega and add post-Mega attacks after it
- UI/export integration:
  - Added `＋攻撃側メガ` and `＋防御側メガ` controls to the battle progression panel.
  - Added quick insert buttons for `+攻メガ` and `+防メガ`.
  - Mega rows support selecting a Mega form when multiple forms exist.
  - Export text now includes Mega Evolution events.
  - Accumulated damage ignores Mega Evolution as damage because saved attack rolls are already fixed.

### Validation

- `npm run typecheck`
- `npm run lint`
- `npm test -- --run` (194 tests passed)
- `npm run build`

### Deployment Plan

- Commit this implementation together with the `plan.md` context update.
- Push the resulting commit history to `main`.
- Confirm GitHub Actions CI and GitHub Pages deployment.

## 2026-06-22 V3.14.1 Critical Hit Defense Rank Fix

### User Request

- Fix a bug where critical hits did not correctly ignore the defender's positive Defense / Special Defense rank modifiers.
- Record the implementation context in `plan.md` and `debug.md`.
- Update app version information to `V3.14.1`.

### Implemented Scope

- Updated `src/application/usecases/CalculateDamageUseCase.ts`.
- Critical-hit handling now strips only the defender's positive `def` / `spd` rank stages before stat calculation:
  - `def +1..+6` and `spd +1..+6` are treated as rank 0 during an effective critical hit.
  - negative defender ranks are preserved, so defensive debuffs still increase critical-hit damage.
  - if the defender has `シェルアーマー` or `カブトアーマー`, the hit is not treated as an effective critical hit and positive defensive ranks remain active.
- The fix is implemented in the use-case layer because `calculateDamage()` receives already rank-adjusted computed stats.
- Updated app version from `3.14.0` to `3.14.1` in:
  - `package.json`
  - `package-lock.json`

### Tests Added

- Added regression coverage in `tests/application/CalculateDamageUseCase.test.ts` for:
  - critical hits ignoring defender `B+2` on physical damage.
  - critical hits ignoring defender `D+2` on special damage.
  - critical hits preserving defender `B-2`.
  - `シェルアーマー` preventing both the critical multiplier and the defensive-rank ignore behavior.

### Validation

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/application/CalculateDamageUseCase.test.ts tests/domain/DamageCalculator.test.ts tests/domain/pkdxCrossCheck.test.ts`
  - 61 tests passed.
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。
- `npm run build`
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。

### Current Status

- Implementation and local validation are complete.
- Deployment has not been performed in this step.

## 2026-07-03 V3.15.0 全体リファクタリング＋バグ修正（マルチエージェント）

### User Request

- Pokemon Champions 加算ダメージ計算ツール全体のリファクタリングとデバッグ。
- メインエージェント（Fable 5）が計画・監督を担当し、実装は Opus 4.8 / Sonnet 5 / Haiku 4.5 のサブエージェントへ振り分ける（トークン最適化）。
- `plan.md` / `debug.md` へ記録後、バージョンを 3.15.0 に上げて本番デプロイまで実施。

### Implemented Scope

- バグ修正（7件）:
  1. きしかいせい/じたばた の威力しきい値オフバイワン修正（p=9 は威力100）。`SpecialMoveCalc.ts`
  2. 急所時に攻撃側の負の攻撃ランク（A/C 下降）を無視する Gen 9 仕様を実装。`CalculateDamageUseCase.ts`
  3. `hex` 特殊分岐の恒真条件デッドコードを削除（`SpecialMoveTag` から `'hex'` も除去）
  4. 反動技での両者同時瀕死を第3吸収バケット `bothFaintProb` で正確に分類。`BattleSequenceCalc.ts`
  5. おやこあい急所込みパスのきのみターン境界二重進行を `noTurnBoundary` フラグで修正
  6. アクティブタブ複製時に古いスナップショットが使われライブUIが巻き戻るバグを修正。`sessionStore.ts`
  7. `beforeunload`/`pagehide` でアクティブタブを自動保存し、リロード時の編集消失を解消
- リファクタリング:
  - `DamageProgressionPanel.tsx` 1,335行 → 319行（`EventRow` / `BackgroundEffectsSection` / `SequenceResultPanel` / `AddEventToolbar` に分割）
  - `DamageResultRow.tsx` 890行 → 502行（`ParentalBondTable` / `VariableMultiHitPanel` / `SelfStatChangeButton` / `buildAttackPayload` に分割、`computeEffectiveRolls` はドメイン層 `RollAggregation.ts` へ）
  - デッドコード削除（`calcStealthRockDamage`）、内部専用シンボルの非公開化、`getHitRolls` 3重複の統合
  - `pokemonStore` のリセットフィールドを `COMMON_RESET_FIELDS` に共通化、`PokemonPanel` のフォルム切替UIを `FormToggle` に統合

### Tests Added

- `tests/domain/SpecialMoveCalc.test.ts`（新規8件）: きしかいせい全境界値
- `tests/application/CalculateDamageUseCase.test.ts`（+4件）: 急所時の攻撃側負ランク無視
- `tests/domain/BattleSequenceCalc.test.ts`（+5件）: 反動同時瀕死・`noTurnBoundary`
- `tests/presentation/sessionStore.test.ts`（新規4件）: タブ複製・スナップショット保存

### Known Limitations（今回は見送り・記録のみ）

- 累積ビューは被ダメイベントの吸収/反動による防御側HP変化を無視する（正確な値はシーケンス出力側に表示）。
- 固定連続技の `usages=ヒット数` 方式では1発ごとにターン境界が進む（はんすう/しゅうかく使用時のみ影響）。
- `DamageCalculator` のタイプ強化アイテムマップの items.json 駆動化は中期改善案として保留。

### Validation

- `npm run typecheck` パス
- `npm run lint` エラー0・警告0
- `npm run test` 13ファイル・227件全パス（206件 → 227件、+21件）
- `npm run build` production build + PWA 生成成功

### Deployment Plan

- `plan.md` / `debug.md` 追記とバージョン 3.15.0 更新を含めてコミット。
- origin/main ベースのブランチから main へ push し、GitHub Actions で Pages デプロイ。

## 2026-07-23 攻撃側ポケモンタブ切替機能（バトレコ方式）

### User Request

- バトレコのダメ計ツールを参考に、現在の計算状態（防御側・フィールド・ダメージ進行）を保持したまま、攻撃側ポケモンのみを最大8個までタブで切り替えられる機能を追加。
- 目的: ガブリアスのじしんを加算 → 交代してメタグロスのコメットパンチで落とせるか、といった複数ポケモン横断の加算計算の円滑化。
- タブは「攻撃側」ラベルの右隣に配置。

### Implemented Scope

- **`src/presentation/store/attackerTabsStore.ts`（新規）**: 攻撃側専用タブストア（persistなし・セッションスナップショット経由で永続化）。
  - `ATTACKER_TABS_MAX = 8`、`initIfEmpty`（冪等）/ `addTab`（現ライブを複製して新タブ作成）/ `switchTab`（ライブ保存→対象復元）/ `closeTab`（最少1タブガード、アクティブ閉鎖時は左隣へ）/ `saveActiveSnapshot`
  - sessionStore と同じ「切替時にライブ→スナップショット保存→復元」方式。復元は `useAttackerStore.setState(clonePokemonSnapshot(...))` の一括マージで、useDamageCalc が1回だけ再計算する。
- **`src/presentation/store/sessionSnapshot.ts`**: `clonePokemonSnapshot` / `genId` を export 化。`SessionSnapshot.attackerTabs?: AttackerTabsSnapshot` を追加（旧永続化データとの後方互換のため optional。無い場合は `snap.attacker` から単一タブを生成）。`snapshotLiveState` はアクティブタブ分をライブ攻撃側から取得。
- **`src/presentation/components/pokemon/AttackerTabsBar.tsx`（新規）**: 番号チップ（1..N）＋「＋」ボタン。アクティブチップに「×」（2タブ以上時のみ）。ツールチップ=ポケモン名。`role="tablist"` 対応。8タブで「＋」は disabled（title「最大8個まで」）。
- **`PokemonPanel.tsx`**: ヘッダーの「攻撃側」h2 右隣に `AttackerTabsBar` を描画（攻撃側のみ）。
- **`Calculator.tsx`**: マウント時に `initIfEmpty()`（新規セッション・旧永続化セッション両対応、StrictMode二重実行安全）。
- 攻守交代（swapStores）はライブストアのみ入れ替え。攻撃側タブの他タブスナップショットには影響しない仕様。

### Tests / Validation

- `tests/presentation/attackerTabsStore.test.ts`（新規9件）: 初期化冪等・追加/切替/閉鎖・深いコピー分離・8上限・防御側非干渉・セッションラウンドトリップ・レガシースナップショット互換。
- `npm run typecheck` / `npm run lint` / `npm run test -- --run`（14ファイル 251件全パス）/ `npm run build` すべて成功。
- ブラウザQA: じしん加算→タブ追加→メタグロス設定→じしん加算→タブ1復帰でガブリアス（SP32振り）完全復元、総合累積 134〜160（2体分合算）維持、リロード後もタブ構成・累積が永続化されることを確認。

### Current Status

- 実装・検証完了。コミット・バージョン更新・デプロイは未実施（ユーザー判断待ち）。

## 2026-08-04 きれあじ修正・がんせきアックス・反動/吸収の常時併記（V3.16.1〜V3.16.3）

### User Request

1. ひこう技→くさタイプの2倍相性が乗っていない疑い（調査の結果、見間違いと確認）
2. つばめがえしに特性きれあじの1.5倍が乗らないバグの修正
3. がんせきアックスの収録
4. 反動技（すてみタックル・ウッドハンマー等）の自傷反動ダメを乱数幅に沿って常時併記
5. 吸収技（ギガドレイン・ドレインキッス等）の回復量も同様に吸収行として常時併記

### V3.16.1（デプロイ済み: PR #70, commit cea80ae）

- **つばめがえし きれあじ補正バグ修正**: `moves.json` の `flags.slice` が `false` だったため
  きれあじ×1.5が不発（再現テストで倍率1.00を確認）。`true` に修正。
  切る属性技25件を全数調査し、誤りはつばめがえしのみだった。
- **がんせきアックス収録**: いわ物理・威力65・命中90・PP16・接触/切る属性
  （バサギリ専用技。ステルスロック設置はダメージ計算外）。`hasSecondaryEffect: true`。
- **ひこう→くさ 2倍相性の検証**: `typeChart.ts`（ひこう行 くさ:2）・`calculateDamage` 実測
  （82 vs 41 = 2.0倍）・くさタイプ105体のタイプデータすべて正常。
  仕様固定のため回帰テストを追加。
- **テスト追加**: data-integrity に切る属性技26件（がんせきアックス含む）の `slice` フラグ検証、
  DamageCalculator に ひこう→くさ2倍 + きれあじ1.5倍/非対象技 の3件。

### V3.16.2 反動ダメージの常時併記

- **`src/domain/calculators/RecoilCalc.ts`（新規）**: 反動計算の共有ドメイン層
  - `recoilRateForMove(move, ability)`: いしあたま/マジックガードで undefined（反動無効）
  - `calcRecoilDamage(actual, rate)`: `max(1, round(actual × rate))`（BattleSequenceCalc と同一式）
  - `calcRecoilRange(min, max, rate, defenderMaxHp)`: 実ダメは防御側最大HPでクランプ
    （オーバーキル分に反動は乗らない）
  - `recoilRateLabel(rate)`: 1/3・1/4・1/2 の分数表示
- **`useBattleSequence.ts`**: ローカル重複していた `recoilRateForMove` / `RECOIL_PREVENT_ABILITIES`
  を RecoilCalc からの import に置換（表示とシミュレーションの式乖離を構造的に防止）
- **`DamageResultRow.tsx`**: 期待/残HP行の直下に反動行を常時表示
  - `反動1/3: X〜Y (攻HP比%〜%)` ＋ 右側に `攻残HP A〜B/攻最大HP`
  - `displayMin/displayMax` ベースのため急所トグル・ばけのかわ表示に自動追随
- 対象10技: すてみタックル・ウッドハンマー・ブレイブバード・フレアドライブ・ボルテッカー・
  ワイルドボルト・とっしん・もろはのずつき・ウェーブタックル・はめつのひかり
- テスト: `tests/domain/RecoilCalc.test.ts` 9件（率解決・特性無効・四捨五入/最低1・クランプ・分数）

### V3.16.3 吸収回復の常時併記

- **`src/domain/calculators/DrainCalc.ts`（新規）**: RecoilCalc と対になる吸収計算の共有ドメイン層
  - `calcDrainHeal(actual, rate)`: `max(1, floor(actual × rate))`（エンジンと同一。反動=round/吸収=floor の差異も忠実）
  - `calcDrainRange(min, max, rate, defenderMaxHp)`: 防御側最大HPクランプ
  - `drainRateLabel(rate)`: 1/2・3/4 の分数表示（分子付き汎用形）
- **`DamageResultRow.tsx`**: 反動行の直下に吸収行（text-success 緑）を常時表示
  - `吸収1/2: +X〜Y (攻HP比%〜%)` ＋ `攻HP回復（最大Nまで）`
- 対象9技: すいとる・メガドレイン・ギガドレイン・ドレインパンチ・きゅうけつ・ウッドホーン・
  パラボラチャージ・ドレインキッス(3/4)・むねんのつるぎ
- テスト: `tests/domain/DrainCalc.test.ts` 6件

### Validation

- `npm run typecheck` / `npm run lint` / `npm run build` すべてパス
- `npm run test` 17ファイル・279件全パス（264件 → 279件、+15件）

### Current Status

- V3.16.1: main マージ・Pages デプロイ済み
- V3.16.2 / V3.16.3: ブランチ `claude/debug-pokemon-damage-calc-Rd6jZ` にコミット済み → 本デプロイでまとめて main へ

## 2026-08-07 V3.17.0 個体登録機能（A+C案ハイブリッド）

### User Request

- X(旧Twitter)のユーザー要望「個体登録機能を付けて欲しい」への対応。
- 議論の結果、A案（パネル内完結: 登録ボタン＋検索候補統合）＋ C案（管理モーダル）のハイブリッドを1リリースで実装。
- 確定仕様: 保存時に一時状態を正規化 / 攻撃側への読込は新規タブ展開 / エクスポートはクリップボード文字列主体 / 完了後 plan.md 追記とバージョン 3.17.0 更新。

### Implemented Scope（Fable 5 司令塔、ストア層=Opus / UI層=Sonnet の2段委任）

- **`src/presentation/store/buildLibraryStore.ts`（新規）**: 個体ライブラリストア。
  - zustand persist（localStorage キー `pcma-builds-v1`、セッションとは独立）で `RegisteredBuild { id, nickname, snapshot, createdAt, updatedAt }` を最大300件保持（新しい順）。
  - `registerBuild` / `renameBuild` / `removeBuild` / `overwriteBuild` / `importBuilds` / `exportAllText` / `exportOneText`。
  - `normalizeBuildSnapshot`: ランク・状態異常・きあいだめ・じゅうでん・メトロノーム段階・軍師ブースト・ブレード/マイティ等の一時状態を初期化し、種族値/タイプ/体重/メガ情報をリポジトリから再解決（保存時・読込時の両方）。メガキーが無効なら基本形態へフォールバック。
  - インポートは28フィールドのホワイトリスト再構築（`coerceSnapshot`）で未知キー・不正値を遮断。エンベロープ `{"app":"pcma-builds","version":1,"builds":[...]}` 形式、availableMegas は出力から省略（再解決可能なため）。
  - `loadRegisteredBuild(side, build)`: 防御側=パネル上書き、攻撃側=新規タブ展開（8タブ上限時は `tabLimit` エラー）。
- **`attackerTabsStore.ts`**: `addTabFromSnapshot(snapshot)` を追加（現ライブ保存→指定スナップショットで新タブ作成・アクティブ化・ライブ復元）。
- **`pokemonStore.ts`**: `defaultAbilityActivated` を export 化（正規化で再利用）。
- **`BuildLibraryModal.tsx`（新規）**: 個体ライブラリモーダル。検索（かな変換対応）・読込・インラインリネーム・個別コピー・上書（2段階確認）・削除（2段階確認）・全コピー・インポート貼付欄。クリップボード失敗時は textarea フォールバック。
- **`PokemonPanel.tsx`**: ヘッダーに「登録」（ニックネームフォーム、トグル式）と「個体」（モーダル起動、ポケモン未選択でも表示）を両パネルに追加。
- **`PokemonSearch.tsx`**: 空クエリでドロップダウンを開くと「登録個体」セクション（最新8件）を表示。選択で `loadRegisteredBuild` 実行（攻撃側=新規タブ）。`side` prop を追加。

### Tests / Validation

- `tests/presentation/buildLibraryStore.test.ts`（新規12件）: 正規化・種族値再解決（メガ/ブレード込み）・上限/空パネルガード・rename/remove/overwrite・防御側上書き/攻撃側新規タブ・8タブ上限・エクスポート/インポートラウンドトリップ・不正データ拒否・未知キー除去・localStorage 永続化。
- `npm run typecheck` / `npm run lint` / `npm run test -- --run`（18ファイル 291件全パス）/ `npm run build` すべて成功。
- ブラウザQA: 登録（正規化・永続化確認）→ モーダル読込で攻撃側タブ新規展開 → 検索欄「登録個体」からの読込でタブ3個目展開 → インポート取込（「1件取り込みました」、省略フィールドの自動解決）をすべて実機確認。

### Notes

- 既知の別件: `@/utils` Vite エイリアスが本番 Rollup ビルドでのみ解決失敗する潜在問題があり、既存の `PokemonRepository.ts` と同様に `BuildLibraryModal.tsx` も相対パスで回避。エイリアス設定自体の修正は別タスクとして起票済み。
- バージョンを 3.17.0 に更新。デプロイは未実施（ユーザー判断待ち）。

### 仕様変更（2026-08-07 デプロイ前）

- ユーザー判断により「攻撃側への読込＝新規タブ展開」を取りやめ、**防御側と同様に現在のパネル（アクティブな攻撃側タブ）を上書き**する仕様へ変更。バージョンは 3.17.0 のまま。
- `loadRegisteredBuild` は `void` 化（攻守とも `setState` 上書き、`LoadBuildResult`/`tabLimit` を削除）。
- `attackerTabsStore.addTabFromSnapshot` を削除（この機能専用だったため）。
- `BuildLibraryModal` / `PokemonSearch` のタブ上限エラー表示を撤去。
- テストを上書き仕様に書き換え（タブ数不変・正規化読込・防御側非干渉を検証）。

## 2026-08-07 V3.17.1 タブバー配置変更＋防御側タブ追加

### User Request

- 攻撃側タブがヘッダー内で他要素と窮屈だったため、「攻撃側」ラベルの下の独立行へ移動。
- 防御側にも同様のタブ切替機能を追加。

### Implemented Scope

- `attackerTabsStore.ts` → `pokemonTabsStore.ts` にリネームし `createPokemonTabsStore(store)` ファクトリへ汎用化。`useAttackerTabsStore` / `useDefenderTabsStore` の2インスタンスを生成（挙動は従来と同一、攻守独立）。
- `AttackerTabsBar.tsx` → `PokemonTabsBar.tsx`（`side` prop、ラベル・aria を側別に生成）。両パネルでヘッダー直下の全幅行に配置。チップ余白を px-2.5 に拡大。
- `sessionSnapshot.ts`: 型を `PokemonTab` / `PokemonTabsSnapshot` に改名し `SessionSnapshot.defenderTabs?` を追加。防御側タブが無い既存保存データは防御側単一タブとして自動移行（`restorePokemonTabs` ヘルパー）。
- `Calculator.tsx`: マウント時に攻守両タブストアを `initIfEmpty()`。
- 個体登録の読込（パネル上書き）は変更なしで両側のアクティブタブに反映される。

### Validation

- typecheck / lint / `npx vitest run --dir tests`（18ファイル 297件全パス、+7件: 防御側切替・攻守非干渉・レガシー移行等）/ build 成功。
  - 注: 並行セッションの worktree（`.claude/worktrees/`）が全体グロブのテスト実行を汚染するため `--dir tests` で実行。CI 環境には worktree が無く影響なし。
- ブラウザQA: 両パネルのタブバー配置（ラベル直下・全幅）、防御側タブ追加・切替・攻撃側非干渉を実機確認。

## 2026-09-02 V3.18.0 「ダメージ進行」ツールバー再設計（常時効果カタログ＋タブ化）

### User Request

- ポケソル（pokesol.app/calc）の Champions 版ダメージ計算機を参考に、「ダメージ進行」パネルのツールバーを再設計する。
- 取り入れる長所: 発生源名付きのカタログ行（例: 「1/16 切り捨て — やけど / しおづけ / すなあらし」）、丸め方式の明示、回数ステッパーによる複合効果の積み上げ、「割合 / 猛毒 / 固定」サブタブ。
- 当ツールの強み（順序を持つ時系列・攻守 2D 同時分布）は維持し、カタログ方式を時系列へ自動展開する「常時効果方式」で両立させる。
- 決定事項: 常時効果方式 / タブ軸は効果種別 / やどりぎは `leechSeed` イベントを廃止しカタログ行へ統合 / きのみ等の攻撃側対応は次フェーズ / バージョン 3.18.0。

### Design（契約: `src/domain/models/PassiveEffect.ts`）

- **PassiveEffect** `{ id, side, kind: damage|recover|leechSeed, amount, timing: start|turnEnd|perAttack, count: number|'all', startTurn, order, presetKey?, label }`
  - `amount`: `ratio{num,den,rounding}` / `fixed{value}` / `stealthRock`（対象タイプのいわ相性）/ `toxic`（k/16 累進、上限 15）
  - `rounding`: floor（切り捨て）/ round（四捨五入）/ roundHalfDown（五捨五超入）/ ceil（切り上げ）。割合は最低 1
- **ターン定義**: `attack`（usages 分）と `setupTurn` がターンを開始。他イベントは進行中ターンに属す。先頭のターン開始前は「ターン 0（開始時）」
- **展開規則（フック層、エンジン変更なし）**
  - `start`: 時系列先頭で count 回
  - `turnEnd`: startTurn 以降の各ターン末（次のターン開始イベント直前と末尾）に 1 回。count がターン数を超える分は末尾に追加ターンとして続ける。'all' は全ターン
  - `perAttack`: その側の攻撃直後（攻撃側= attack 各 usage、防御側= incoming）に 1 回。startTurn 以降 count 回
  - 同一ターン末の適用順は `order`（TURN_END_ORDER: 天候 → グラス回復 → 持ち物回復 → アクアリング → やどりぎ → どく → やけど → のろい → バインド → しおづけ → カスタム）で昇順
  - `leechSeed`: side が被ダメ側。SeqEvent `leechSeed{direction: side==='defender' ? 'fromAttacker' : 'fromDefender', amount}` に変換
  - `toxic`: 適用回数 k を効果ごとに数える
- **ストア（progressionStore）**
  - `passiveEffects: PassiveEffect[]` を新設
  - `addPassiveEffect(e: Omit<PassiveEffect,'id'>): string` / `updatePassiveEffect(id, patch)` / `removePassiveEffect(id)` / `clearPassiveEffects(tab?: 'damage'|'recover')`
  - `hasSequenceImpact` は「攻撃側 side の常時効果あり」も true とする。防御側のみの常時効果は攻守シミュレーション出力を出さないが総合累積には反映する
  - 旧 `constDmg / constRec / poisonTurns` はフェーズ A では据え置き（非推奨）、フェーズ C で撤去。`leechSeed` イベント種別は復元互換のため型に残し、追加 UI は撤去
  - 復元時の移行: constDmg>0 → 固定 damage start count1（防御側）/ constRec>0 → 固定 recover turnEnd 'all' / poisonTurns>0 → toxic turnEnd count=poisonTurns / 旧 leechSeed イベント → leechSeed 常時効果（count 1、side = 被ダメ側）
- **フック出力（useBattleSequence）**
  - `passiveSchedule: { start: AutoEventItem[]; afterEvent: Record<eventId, AutoEventItem[]>; trailing: AutoEventItem[] }`、`AutoEventItem = { turn, side, kind, label, amount, effectId }`
  - `resolved` にも自動展開分を `auto: true` 付きで含める（ステップ別 HP 表に出す）
- **UI**
  - 時系列直下に 3 タブ（イベント / 定数ダメ / 回復）。開始 HP はパネル見出し右に常時表示
  - イベントタブ: ターン進行（被ダメ・痛み分け・補助攻/防・メガ攻/防・リサイクル）と手動 HP 補正（防/攻 × ダメ/回復）を末尾追加
  - 定数ダメタブ: サブタブ 割合 / もうどく / 固定。回復タブ: 割合 / きのみ / 固定 / 単発。右上に対象トグル [防御側 | 攻撃側]（きのみは防御側専用）
  - カタログ行: ラベル・発生源・タイミングバッジ・`[−] N [+]`・「全」チップ（turnEnd/perAttack のみ）・詳細（開始ターン）。単発行（oneShot）は時系列末尾へ回復イベントを追加
  - 時系列: 自動展開分を「T1 末: すなあらし −9 · たべのこし +9」形式の淡色ゴースト行で表示。attack/setupTurn 行に T 番号チップ
  - 行内の挿入ボタン群は「＋」1 つのポップオーバー（イベントタブと同じ分類）に集約。タブ＝末尾追加、ポップオーバー＝直後挿入
  - AddEventToolbar / BackgroundEffectsSection / 「イベントへ移動」は撤去

### 実施計画（Fable 司令塔）

- フェーズ A（Opus）: 展開ロジック `src/domain/calculators/PassiveEffectExpansion.ts`、ストア・スナップショット移行、フック統合、エクスポート/耐久調整の追従、テスト
- フェーズ B（Sonnet、ワークツリー並列）: EventInsertMenu、EventRow の「＋」集約と T 番号、ProgressionTabs（イベントタブ実装、定数ダメ/回復はスタブ）、開始 HP の見出し移設、AddEventToolbar 撤去
- フェーズ C（Sonnet）: 定数ダメ/回復タブ本体、きのみサブタブ移設、ゴースト行、BackgroundEffectsSection と旧フィールド撤去
- 検証（Haiku/Sonnet）: typecheck / lint / test / build、Playwright で 390 / 768 / 1280px の実機確認

### Implemented Scope（2026-09-02、Fable 5.1 司令塔 / データ層＝Opus / UI 骨格＝Sonnet / タブ本体＝Opus）

- **契約**（Fable）: `src/domain/models/PassiveEffect.ts` — 型・`PASSIVE_PRESETS`（short 名付き）・丸め・`resolvePassiveAmount`・`computeTurnRanges` / `countTurns`
- **フェーズ A**: `src/domain/calculators/PassiveEffectExpansion.ts`（`buildPassiveSchedule` / `autoItemToSeqEvent` / `autoItemLabel`、trailing 上限 20 ターン）、`progressionStore.passiveEffects` と CRUD、`sessionSnapshot` の旧フィールド移行（`migrateProgressionSnapshot`）、`useBattleSequence` の差し込み（start → 攻撃側 perAttack → 防御側 perAttack → ターン末 → trailing、`resolved` に `auto/turn`）、`useAccumulatedDamage` の統合パス拡張、`AccumExportButton` の「常時効果:」出力
- **フェーズ B**: `eventInsertActions.ts` + `EventInsertMenu.tsx`（`EventInsertGrid` / `EventInsertPopover`）、`EventRow` の「＋」集約と T 番号チップ、`ProgressionTabs.tsx`、開始 HP の見出し移設、`AddEventToolbar.tsx` 削除
- **フェーズ C**: `PassiveCatalog.tsx` / `PassiveEffectRow.tsx` / `passiveCatalogUtils.ts` / `BerrySection.tsx` / `PassiveGhostRow.tsx`、`BackgroundEffectsSection.tsx` 削除、`constDmg / constRec / poisonTurns` のライブ状態撤去（スナップショットの optional 入力としてのみ残置）、`hasSequenceImpact` の `passiveEffects` 必須化、見出し「ダメージ進行」の折返し修正、react-refresh 警告 0 化
- **ドキュメント**: CHANGELOG 3.18.0、CLAUDE.md（V3.18.0 節・ファイル表）、`package.json` 3.18.0

### Validation

- `npm run typecheck` / `npm run lint`（警告 0）/ `npx vitest run --dir tests`（25 ファイル 387 件、323 → 387）/ `npm run build` すべてパス
- Playwright（390 / 768 / 1280px）: 横スクロールなし。ガブリアス→カバルドン じしん×2 に すなあらし「全」＋ステルスロック＋たべのこし「全」を積むと総合累積 122〜146（急所込み 0.2%）→ 133〜157（急所込み 6.9%）に変化し、ゴースト行に「開始時: ステロ 防−11」「T1末: すなあらし 防−11 · たべのこし 防+11」「T2末: …」が表示されることを確認

### Current Status

- **攻撃側きのみ対応（追加実装、Opus）**: `BattleSequenceCalc` に `attackerBerry` と両側独立の状態 packing を追加、`progressionStore` のきのみ設定を `BerryConfig`（`defenderBerry` / `attackerBerry`、`setBerry(side, patch)`）へ統合、`rearmBerry` に `side` を追加（「＋リサイクル（攻）/（防）」）、`BerrySection` を側対応に変更、スナップショット移行・エクスポート追従。テスト 387 → 412 件。ブラウザ確認: ガブリアス vs カバルドン じしん被ダメ×3 で攻撃側オボンなし生存 0.0% → あり 98.8%
- ユーザー指示により main へマージ・Pages デプロイを実施（V3.18.0）
- **V3.18.1 ゴースト行の固定化（Opus）**: `PassiveEffectPinning.ts`（純関数）、ストア `pinPassiveEffects / pinAllPassiveEffects`、ゴースト行の「固定化」と見出しの「すべて固定化」、`EventRow` の「固定」バッジ、usages 分割、`hasSequenceImpact` の宿り木対応。等価性テスト 5 件（固定化前後で撃破率・分布・攻撃側瀕死率が完全一致）を含めテスト 412 → 432 件。ブラウザ確認: じしん×2＋すなあらし全＋ステロで「総合累積 155〜179 (84.7〜97.8%) 急所込み 8.2%」が固定化前後で同一文字列
- V3.18.1 も main へマージ・Pages デプロイ済み
- 注: ポケソル本体・説明書・解説記事のドメインはこのセッションの egress ポリシーで遮断されていたため、UI 分析はユーザー提供のスクリーンショットに基づく

## 2026-09-10 V3.19.0 レギュレーション M-C 対応（Fable 司令塔・マルチエージェント）

### User Request

- 添付画像のロースター（メガ 6 体・通常 25 体＋イキリンコ 4 色）と持ち物 12 種を Reg.M-C として反映する。種族値・特性等の詳細はこちらで調査する。
- Fable を司令塔とし、Opus / Sonnet / Haiku をサブエージェントとして使い分けてトークンを最適化する。

### 実施体制

- Fable: 現状把握の統括、データ突合スクリプト、仕様確定、差分レビュー、ゴミエントリ削除・特性和訳の最終クリーンアップ、ドキュメント・リリース
- Sonnet ×5: plan/debug/CHANGELOG 要約、Web 調査（WebFetch はプロキシで遮断・WebSearch 要約のみ）、Showdown learnsets との習得技突合、データ追記（JSON 5 ファイル＋整合性テスト）
- Opus ×1: 計算エンジン・UI・テストの実装
- Haiku ×1: コード内の特性／持ち物参照の棚卸し

### 一次情報の扱い

- 種族値・タイプ・体重・技データ: Showdown `data/pokedex.ts` / `moves.ts`（raw.githubusercontent.com はプロキシ許可）。Legends Z-A 由来メガも収録済み
- 新メガの特性: 公式 X（@Poke_Champ_jp）の告知で確定（アブソルZ=きれあじ、ガブリアスZ=ふゆう、ルカリオZ=はどうのぼうご＝接触技の被ダメ半減）。はどうのぼうご の効果は Showdown の `auraguard`（contact ×0.5, breakable）と一致
- Web 要約に含まれた誤り（ねらいうち＝かくとう、ドラムアタック＝グソクムシャ等）は Showdown で棄却

### Current Status

- 実装・検証完了（typecheck / lint / vitest 31 ファイル 522 件 / build）。V3.19.0 としてブランチへコミット・プッシュ
- リリース前調整（バージョン据え置き）: スターアサルト名修正 / きょけんとつげき使用後状態（最終ダメ ×2・必中・攻守トグル・ダメージ進行の自動 2 倍、3 値スケール）/ がんじょうあご / コードレビュー指摘 5 件の修正（エクスポート反映・ゴツゴツメット接触判定・isMoldBreaker 集約）。最終 33 ファイル 554 件
- Web 突合（Sonnet）: 6 メガ・23 体・7 持ち物・14 技すべて公開情報と一致。M-C パッチの下方修正（ねがいごと・ちからをすいとる）は変化技のためダメージ計算に影響なし
- ユーザー指示により main へ fast-forward マージ・Pages デプロイを実施（2026-09-10）
- 既知の残課題: 和名化した特性のうち計算未実装のもの（がんじょうあご・こおりのりんぷん・トランジスタ・りゅうのあぎと・いわはこび・こだいかっせい／クォークチャージ・わざわい系 等）は別タスク

## 2026-11-30 レギュレーション M-D 準備（未リリース・12/2 以降にマージ）

### User Request

- 今週水曜（12/2）から Reg.M-D に移行するため、新レギュレーション更新の準備をしておく。

### 判明している公式情報（11/30 時点）

- 期間: 2026-12-02（メンテナンス後）〜 2027-03-03 10:59。M-C のポケモンは引き続き使用可
- 追加: 計 24 匹・メガ 4 種（英語版公式）。名前が出ているのは ヒードラン／ヘイラッシャ／シャリタツ、メガヒードラン（みずがため）、メガシャリタツ（新特性 とくじょう）のみ。全名簿は「後日発表」
- 12/2 バランス調整（全レギュレーション）: いわなだれ 命中 95・ひるみ 20% / いやなおと・きんぞくおん 命中 100 / はがねのつばさ・こおりのいぶき 命中 100 / もらいびの威力アップ状態がメガシンカ後も継続 / すじがねいりが みがわり を無視 / 習得技追加（じこあんじ・じゃれつく・はねやすめ・なまける・おいかぜ・ワンダールーム。当ツールは習得技制限を持たないため対応不要）
- 情報源: 公式お知らせ page/877・878 を引用した GitHub Issue（nonz250/ai-rotom#224）と検索結果。この実行環境からは公式サイト・攻略サイトへ到達不可（ネットワーク許可外）のため、公式本文は未読

### 実施内容（Fable 司令塔 / Sonnet: データ・スクリプト / Opus: エンジン）

- データ・エンジン・テスト・スクリプトの内容は CHANGELOG の Unreleased と CLAUDE.md「未リリース: レギュレーション M-D 準備」を参照
- 予想段階の候補を事前チェック: ラティアス／ラティオス／アマルルガ／コバルオン／テラキオン／ビリジオン、メガラティアス／メガラティオスは収録済み。Showdown にあって未収録のメガは メガディアンシー／メガゼラオラ／メガケケンカニ／メガマギアナ（解禁されれば要追加）

### Current Status

- 検証: typecheck / lint / vitest 44 ファイル 753 件 / build すべて通過。ブランチ `claude/pensive-hamilton-ddsb1e` にプッシュ済み。バージョンは未採番（3.21.6 のまま）、main 未マージ
- 残作業（12/2）: 全名簿・残りメガ 2 種の確認と追加、メガヒードラン／メガシャリタツの種族値・体重をゲーム内表示で確認、バージョン採番、main マージ

### 追記（2026-11-30）: すじがねいりの新効果

- 公式（11/18 発表・12/2 適用）: 従来の「技を引き受ける特性や技の影響を無視」に加え、相手の みがわり を無視して技を出せる。対象は メガエアームド／ジュラルドン／ブリジュラス
- 当ツールは みがわり をモデル化していないため計算値への影響はなし。判定を `SubstituteBypass.ts` に集約し、結果行に「みがわり貫通」バッジを追加
- 調査中に すりぬけ の壁無視が未実装と判明し、併せて修正（こちらは計算値に影響）
- 未着手の選択肢: ダメージ進行に みがわり（最大 HP の 1/4 を消費して身代わりを作り、貫通しない攻撃を身代わりが受ける）を導入する。2D エンジンに身代わり HP の状態を足す規模の変更になるため、要否はユーザー判断

### 追記（2026-11-30）: みがわりモデルの導入

- ユーザー指示: ダメージ計算 UI に「みがわり」ボタンを置き、作成時の 1/4 ダメージと、みがわり込みの連続ダメージを計算できるようにする
- 実装（Opus）: ダメージ進行に `substitute` イベントを追加し、2D エンジンの状態に両側の身代わり HP を持たせた。仕様・状態キー・制限は CLAUDE.md「未リリース: レギュレーション M-D 準備」の「みがわりモデル」を参照
- 検証: typecheck / lint / vitest 49 ファイル 813 件 / build。旧エンジンとのランダム 300 シナリオ比較で、みがわり無しの結果がビット一致。ヘッドレスブラウザで ガブリアス → メガガルーラ（HP207・身代わり51）に「げきりん → みがわり（防）→ いわなだれ → どくづき」を組み、作成 100% / 残HP 1〜7・破壊 12.5% / 破壊 87.5% / 総合累積 撃破 10.9% を確認（手計算と一致）

## 2026-12-02 レギュレーション M-D 対応（V4.0.0 リリース）

### 経緯

- ユーザー指示: 本日から M-D 開始。Showdown から M-D の新要素を網羅的に収集して適用し、v4.0.0 でリリースする
- Showdown に `data/mods/champions/`（M-D 対応済み）があることを確認し、これを一次情報にした。`config/formats.ts` の Reg M-C banlist から M-D の新規解禁（持ち物 8・メガストーン 4）を特定

### 実施内容（Fable 司令塔 / Sonnet: 全件監査・データ適用 / Opus: エンジン）

- **監査（Sonnet）**: 名簿・特性・技・持ち物・計算式を `champions` mod と機械的に突合。報告は司令塔側で再検証し、英名の表記違いによる誤検出（おはかまいり・うらみつらみ・ドラゴンアロー・フレアソング、イキリンコ 2 色、シャリタツの見た目フォルム等）を除外
- **データ（Sonnet）**: ポケモン 11・メガケケンカニ・持ち物 3・特性 2・技 18 を追加、既存技の差分（威力・命中・優先度・急所・反動・フラグ・タイプ・自ランク変化・PP 約 70 件）を修正
- **エンジン（Opus、別ワークツリー）**: どくぼうそう ×2／ねつぼうそう、ドラゴンスキン、メガソーラーの適用範囲、まもる貫通 ×0.25、タイプ相性・いのちのたま・たつじんのおび の丸め、フライングプレス、シェルアームズ、しおづけ 1/16
- **司令塔**: 両者のレビュー・統合、収録データとエンジンの配線テスト（`RegMDIntegration.test.ts`）、ドキュメント、バージョン採番
- 詳細は CHANGELOG `[4.0.0]` と CLAUDE.md「V4.0.0: レギュレーション M-D 対応」を参照

### Current Status

- 検証: typecheck / lint（既存 warning 1 件のみ）/ vitest 52 ファイル 867 件 / build すべて通過
- バージョン 4.0.0。main へマージしてデプロイ

### 残課題（次回以降）

- 威力段階の補正（テクニシャン・かたいツメ・ちからずく・スキン ×1.2・ちからのハチマキ・タイプ強化アイテム等）を乱数後ではなく威力段階へ移す（現状 ±1 ずれる乱数がある）。`@smogon/calc` を devDependency にしたクロスチェックテストの導入とセットで行う
- ダブルバトルの範囲技補正 ×0.75（トグル）
- Champions で使えないポケモン・技・持ち物の絞り込み（または「M-D 使用可」表示）
- 変化技 28 件の収録、オーラぐるま のタイプ変化、シェルアームズ被ダメ時の接触判定

### 追記（2026-12-02）: 威力段階補正の再構成と @smogon/calc クロスチェック

- ユーザー指示: 残課題「威力段階補正を乱数前へ移し @smogon/calc と突合」をこのセッションで実施
- 実装（Opus）: `DamageCalculator.ts` を 威力 / 攻撃 / 防御 / 最終補正 の 4 段階で 4096 連結する構造へ再構成。`tests/domain/smogonCrossCheck.test.ts`（542 ケース）で 16 ロール完全一致。改修前エンジンは同じ表で 231 ケース不一致だった
- 併せて見つかった不具合（もふもふ 接触 2 倍、かたやぶり の貫通漏れ、ピンチ特性のタイプ判定、テクニシャンの威力判定、メトロノームの段階）を修正。詳細は CLAUDE.md「V4.0.0 追補: 補正段階の 4096 連結化」と debug.md
- 検証: typecheck / lint / vitest 53 ファイル 1409 件 / build。ユーザー指示によりバージョンは 4.0.0 のまま据え置き、md のみ更新して main へマージ・デプロイ
- 上の残課題リストの 1 件目は完了。残り: ダブルの範囲技補正、Champions 使用可否の絞り込み、変化技の収録、オーラぐるま、シェルアームズ被ダメ時の接触判定、きょけんとつげき ×2 の連結位置

## 2026-12-03 きずなへんげゲッコウガ

- ユーザー指示: きずなへんげゲッコウガの実装
- 調査: Showdown `champions` mod では Greninja-Bond が使用可・Greninja-Ash は不可、きずなへんげ は第 9 世代仕様（撃破後 A・C・S +1、1 回）。攻略サイトでは Champions での きずなへんげ の記載を確認できず、根拠は Showdown のみ
- 実装（Sonnet）: 専用フォルム id=10116 の追加、メガの共有解決、発動トグル（ランク ±1 の往復）、状態の伝搬、テスト 15 件。詳細は CLAUDE.md「V4.0.0 追補: きずなへんげゲッコウガ」
- 検証: typecheck / lint / vitest 54 ファイル 1424 件 / build、ヘッドレスブラウザで検索・トグル・ダメージ変化を確認
- Current Status: ユーザー指示によりバージョンは 4.0.0 のまま据え置き、md への追記のみで main へマージ・デプロイ

## 2026-12-09 日本語内部データの公式和名突合（v4.0.1）

- ユーザー指示: 性格の日本語名・補正がおかしい。性格以外にもおかしな日本語内部データがあれば全て修正
- 調査: PokeAPI の `*_names.csv`（ja-Hrkt）と性格・特性・技・持ち物・ポケモン全件を英名キーで突合
- 修正: 性格（がんじょう → わんぱく、旧わんぱく → のうてんき）、特性（バリアフリー / ぎたい / てつのトゲ、誤エントリ・重複の整理）、ポケモン（フレフワン / バケッチャ）、持ち物（きせきのタネ / ようせいジュエル）。詳細は CLAUDE.md「V4.0.1」と CHANGELOG
- 検証: typecheck / lint / vitest 54 ファイル 1428 件 / build
- Current Status: PR #81 で main へマージ済み。初回の Pages デプロイは GitHub 側の一時障害（artifact metadata 取得失敗）で失敗したため、この追記のマージで再デプロイ

## 2026-12-13 技によるタイプ消失（v4.1.0）

- ユーザー指示: はねやすめ の接地・ひこう消失、もえつきる の ほのお消失、でんこうそうげき の でんき消失を再現
- 実装: `TypeLoss.ts`（`applyTypeLoss`）、ストアの `types` を実効タイプとして保つ方式、パネルの「タイプ変化」トグル、ダメージ進行での自動反映（もえつきる・でんこうそうげき 使用後）。詳細は CLAUDE.md「V4.1.0」
- 検証: typecheck / lint / vitest / build、ヘッドレスブラウザで はねやすめ中のカイリューに じしん が当たることを確認
- 残課題: はねやすめ の時系列自動管理、加算済み与ダメへの途中からのタイプ消失反映

## 2026-12-19 v5.0.0 大規模改修（残課題解消・UX/UI リデザイン・全5層リファクタリング）

- ユーザー指示: 各 CLI のフロンティアモデルを活用して v5.0.0 を実装し、設計・改修記録を Markdown に残す
  1. Phase 1（"その他" の残課題4項目）: **GPT-6.3-Astra ＋ GPT系サブエージェント**（コミット `8e9ad3d`）
     - 被ダメ側のドレイン・反動による防御側 HP 変動を `BattleSequenceCalc` / `useBattleSequence` に反映
     - 固定連続技のターン境界進行（`multiHit` 化＋旧セッション移行）
     - タイプ強化アイテムを `items.json` に移行し、`scripts/generate-item-boosts.mjs` 経由で `itemTypeBoost.ts` を生成
     - GitHub Actions（`ci.yml` / `deploy.yml`）を Node 24 対応アクションへ更新
  2. Phase 2（UX/UI 大規模リデザイン・ダメージ進行周り中心）: **UX = Gemini 4 Carbon ＋ Gemini系サブエージェント / UI = Claude Fable 5.2 ＋ Claude系サブエージェント**（コミット `2eeaf1f`）
     - 設計書 `docs/v5.0.0-ux-ui-design.md` を策定し、ダメージ進行パネル・タイムライン・ヘッダー・常時効果/きのみタブ・ゴースト行統合（`AutoEffectGhostRow`）・`QuickAddBar`・`RowActionMenu`・WCAG AA コントラスト改善を実装
  3. Phase 3（全体大規模リファクタリング）: **GPT-6.3-Astra メインオーケストレーション ＋ GPT系・Claude Fable 5.2 サブエージェント**（コミット `0ca6931`）
     - 設計・監査記録 `docs/v5.0.0-refactoring-plan.md` を策定
     - Track A（Domain / Application / Data / Infrastructure）を GPT-6.3-Astra ＋ GPT系サブエージェントで分割・ESLint 層境界ルール追加
     - Track B（Presentation B1〜B6: `useBattleSequence`, `PokemonPanel`, `MegaToggle`, `DamageResultRow`, `EventRow`, `pokemonStore`, `sessionSnapshot`）を Claude Fable 5.2 ＋ Claude系サブエージェントで分割・`react-refresh` 警告解消
     - 最終監査（不要型断言除去、`caniuse-lite` 更新、Chrome 実機動作確認）を実施
  4. Phase 4（v5.0.0 バージョン更新・Markdown 記録更新・最終検証）
- 検証: `npm run typecheck` 合格 / `npm run lint` エラー0・警告0 / `npm test` **76ファイル・1,638テスト全件合格**（`@smogon/calc` 542件・`pkdx` 10件含む）/ `npm run build` 成功・警告0
- Current Status: `feat/v5.0.0` ブランチに Phase 1〜4 をコミット完了。`sho-pc` 同期用 git bundle 作成済み

## 2026-12-23 v5.0.1 変動連続技の撃破率修正

- 標準2〜5発分布を35/35/15/15に修正。旧セッションの標準分布を移行。
- 技行・パネル・ヘッダー・累積/進行のKOを命中時の加重確率に統一。期待ダメは全乱数平均を使用。
- ガブリアス対ガブリアスのスケイルショット、全変動連続技、特殊分布・特性・復元の回帰テストを追加。
- 検証完了: typecheck / lint / test（77ファイル・1,660件）/ build 成功。未コミット。

## 2026-12-24 v5.0.2 威力未設定技・すばやさ・体重依存技の修正

- 両技のタグを設定し、ジャイロボールの +1、実効すばやさと体重特性の補正を実装。
- 攻守両パネルの威力・根拠表示を計算と統一。威力未設定の攻撃技を監査し、残り17技も同バージョンで対応。
- 6技の16ロール比較を30ケース追加。カビゴンの3特性、無効表示、結果バッジ、攻守反転を回帰テストで確認。
- 固定・HP依存・反射・一撃必殺の13技を進行に統合。はきだす・プレゼント・なげつける・ふくろだたきは通常の威力計算と多段処理を利用。
- かるわざ・スロースタート・両側のおいかぜを追加。技枠の入力、タブ復元、攻守交代、旧データ互換を確認。
- 検証完了　typecheck / lint / test（80ファイル・1,804件）/ build 成功。未コミット。

## 2026-12-25 v5.0.3 フィールド・天候依存の威力変動技の修正

- ワイドフォースのサイコフィールド下の ×1.5 を威力段階（6144）で適用し、表示威力も 120 に統一。
- 横展開でライジングボルト・ミストバースト・ソーラービーム / ソーラーブレード・アイアンローラーの抜けを修正。だいちのはどう・ウェザーボールは問題なし。
- @smogon/calc（Champions）との全 16 ロール比較と UI 表示の回帰テストを追加。
- 検証完了: typecheck / lint / test（82ファイル・1,863件）/ build 成功。

## 2027-01-01 v5.0.4 Showdown 差分台帳への対応

- 台帳の19件を Showdown `056e823`、`@smogon/calc`、既存の収録方針と照合し、17件を修正。内訳と据え置いた2件の理由を `debug.md` に記録。
- メガ ID と正規名、ザシアン両形態のタイプ、特性2件の既存値と最大PP 5件の Champions 換算値を回帰テストで確認。ドラゴンハンマー（D19）は全16ロールを比較。
- Showdown の Champions `calculatePP` と全621技で一致。既存のフィルタ済みデータからの再生成でも最大PP 5件を保持。
- `package.json` と `package-lock.json` を 5.0.4 に更新。成果物は `fix/v5.0.4` のローカルコミット。
- 検証完了。typecheck / lint（エラー0・警告0）/ test（83ファイル・1,872件）/ build 成功。
