# Pokemon Champions Damage Calculator — CLAUDE.md

## プロジェクト概要

ポケモンチャンピオンズ向けダメージ計算機（React + TypeScript + Vite）。  
GitHub Pages でホスティング、PWA 対応。現在バージョン: **5.0.4**

- 本番 URL: `https://advancehacker9361.github.io/pokemon-champions-damage-calc/`
- リポジトリ: `advancehacker9361/pokemon-champions-damage-calc`
- デフォルトブランチ: `main`（GitHub Actions で Pages 自動デプロイ）

---

## アーキテクチャ

クリーンアーキテクチャ 5 層構成。`tsconfig.json` に `@/domain`, `@/application`, `@/data`, `@/presentation`, `@/infrastructure` のパスエイリアスが設定されている。

```
src/
├── domain/          # ビジネスロジック（計算、モデル、定数）
├── application/     # ユースケース（CalculateDamageUseCase 等）
├── data/            # リポジトリ + JSON データ（外部 API なし）
├── presentation/    # React コンポーネント + Zustand ストア + hooks
│   ├── components/
│   │   ├── pokemon/    # PokemonPanel（攻撃側・防御側）
│   │   ├── moves/      # MoveSelect, MoveSlots
│   │   ├── field/      # FieldStateBar（天候/フィールド/壁）
│   │   └── results/    # DamageResultArea, DamageResultRow, DamageAccumPanel
│   ├── store/          # Zustand ストア
│   ├── hooks/          # useDamageCalc 等
│   └── pages/          # Calculator.tsx（メインページ）
└── infrastructure/  # version.ts（__APP_VERSION__ を Vite から注入）
```

---

## Zustand ストア

| ストア | 役割 |
|--------|------|
| `useAttackerStore` | 攻撃側ポケモン設定（種族・努力値・性格・技・特性・持ち物・メガ・ランク補正等） |
| `useDefenderStore` | 防御側ポケモン設定（同構造） |
| `useFieldStore` | 天候・フィールド・壁（リフレク・ひかりのかべ・オーロラベール） |
| `useResultStore` | ダメージ計算結果（MoveResult の配列、`result` と `critResult` を持つ） |
| `useAccumStore` | 累積ダメージ（エントリーリスト、使用回数 1–9） |
| `useSessionStore` | タブ（複数計算状態）管理。各タブが攻撃側/防御側/フィールド/累積のスナップショットを保持し、切替時にライブストアへ復元（V3.3.0） |

---

## V2.1 で実装した主要機能（設計の経緯）

### 1. 加算パネルの統合（単一 "+ 加算" ボタン）

- **変更前**: ダメージ結果行の 1–5 回ボタン ＋ DamageCalcPanel の重複 UI
- **変更後**: 各行に "+ 加算" ボタン1つ、DamageAccumPanel に `[−] ×N [+]` 調整 UI
- `DamageCalcPanel.tsx` は削除し `DamageAccumPanel.tsx` に統合
- 異なる攻撃側/防御側の組み合わせを横断した累積ダメージが可能

### 2. FieldStateBar の位置変更

- 天候/フィールド/壁パネルをページ上部から「結果行 ↓ FieldStateBar ↓ 加算パネル」の間に移動
- `DamageResultArea.tsx` 内で `<FieldStateBar />` を差し込み
- `Calculator.tsx` から `<FieldStateBar />` を削除

### 3. 急所（クリティカルヒット）トグル

- 各ダメージ結果行に「急所」ボタンを追加（黄色）
- `useDamageCalc.ts` で通常ダメージと急所ダメージを両方計算し `critResult` として保持
- 急所時は壁無効・1.5× 補正・ランク補正の扱いが変わる
- 急所モードで "+ 加算" すると急所ダメージが加算される

### 4. 自己デバフ技の簡易ランク低下ボタン

- りゅうせいぐん・オーバーヒート・リーフストームなどで使用後に C ランクを簡単に下げられるボタン
- `moves.json` に `selfStatDrop: { stat: "spa", stages: -2 }` を追加
- `DamageResultRow.tsx` でボタンとして描画、現在ランクが既に -6 の場合は disabled
- **自動適用ではなく手動ボタン**（意図しない変更を防ぐため）

### 5. 体重依存技の修正（けたぐり・くさむすび・ヘビーボンバー）

#### 5-1. 体重境界の比較演算子修正
- `SpecialMoveCalc.ts` の `getWeightPower` で `weight <= maxWeight` → `weight < maxWeight` に変更
- Showdown 準拠の `>= N` 形式と等価に（境界値での判定が正しくなる）
- 例: 100.0kg のポケモンは従来パワー 80 → 正しくはパワー 100
  - フシギバナ(100.0)・メガガルーラ(100.0)・メガラグラージ(102.0) など

#### 5-2. メガシンカ時の体重更新
- `pokemon-mega.json` に全 74 件の `weight` フィールドを追加
- `MegaPokemonRecord` 型にも `weight?: number` を追加（`schemas/types.ts`）
- `pokemonStore.ts` の `setPokemon` / `setMega` / `setMegaForm` でメガ時に体重を切り替え
- 主要な体重変化（パワー帯をまたぐもの）
  - メガガルーラ: 80 → 100（80 → 100）
  - メガガブリアス: 95 → 130（80 → 100）
  - メガヤドラン: 78.5 → 120（80 → 100）
  - メガミュウツーY: 122 → 33（100 → 60、大幅減量）
  - メガヤミラミ: 11 → 161.2（40 → 100、大幅増量）
  - メガピジョット: 39.5 → 50.5（60 → 80）
  - メガラティアス: 40 → 52（60 → 80）

#### 5-3. ヘビーボンバーの正しい実装
- 変更前: `special: "low-kick"`（防御側体重のみ）で誤計算
- 変更後: 新 `heavy-slam` タグを追加し、攻撃側/防御側の体重比で威力決定
  - 比 ≥ 5 → 120 / ≥ 4 → 100 / ≥ 3 → 80 / ≥ 2 → 60 / それ未満 → 40
- `SpecialMoveContext` に `attackerWeight?` を追加、`DamageCalculator.resolvePower` から渡す
- `Move.ts` の `SpecialMoveTag` に `'heavy-slam'` を追加

### 6. 技データスキーマ拡張（V2.1 追加分）

#### 6-1. 複数ステータス変化 `selfStatDrops`
- 単一の `selfStatDrop` に加え、複数ステータスを同時変化させる `selfStatDrops: { stat, stages }[]` を追加
- 例: アーマーキャノン・むねんのつるぎ（使用後 def -1 かつ spd -1）
- `schemas/types.ts` と `domain/models/Move.ts` の両方に定義
- `DamageResultRow.tsx` のボタン表示は両フィールドに対応（単一 + 複数両方）
- 自ステータス上昇（stages > 0）もサポート

#### 6-2. 確定急所技 `alwaysCrit`
- `alwaysCrit?: boolean` フィールドを追加（トリックフラワー等）
- 計算時は常に急所補正で評価される（急所トグル不要）

#### 6-3. 段階威力型連続技 `MultiHitData: { type: 'escalating' }`
- 連続技の発ごとに威力が変化するタイプ（例: トリプルアクセル = 20→40→60）
- 既存の `fixed` / `variable` に加え `escalating: { powers: number[] }` を新設
- `MoveResult` に `perHitResults`・`critPerHitResults` を追加し、発ごと個別結果を保持（ばけのかわ処理に使用）

### 7. バグ修正・技仕様追加（V2.1 追加分）

#### 7-1. ギルガルド攻守交代バグ修正
- `Calculator.tsx` の `swapStores()` で `pick` 関数に不足フィールドを追加
  - 追加: `isBlade`, `availableMegas`, `megaKey`, `abilityActivated`, `proteanType`, `proteanStab`, `movePowers`, `supremeOverlordBoost`
- バトルスイッチでブレードフォルムにした後に攻守交代すると種族値が逆転する不具合を解消

#### 7-2. アシストパワー・つけあがるの威力計算実装
- `stored-power` タグの実装が未完だったため修正
- `SpecialMoveContext` に `attackerRankModifiers?` を追加
- `resolveSpecialMove` の `stored-power` ケースで `20 + 20 × Σ(正のランク補正)` を計算
- `DamageCalculator.resolvePower` から `attackerRankModifiers` を渡すよう修正
- `moves.json` の「つけあがる」に `special: "stored-power"` を設定（アシストパワーは設定済みだった）

#### 7-3. しっぺがえしの可変威力対応
- `moves.json` の「しっぺがえし」に `powerOptions: [50, 100]` を追加
- 後攻時の威力2倍（50→100）を UI から選択できるようにした

#### 7-4. たたりめの可変威力対応
- `hex` 特殊ケースは `SpecialMoveContext` に `defenderStatus` がなく常に130を返すバグがあった
- `special: "hex"` → `special: null` に変更し、`powerOptions: [65, 130]` を追加
- 相手の状態異常時の威力2倍（65→130）を UI から手動選択できるようにした

### 8. UI 追加（デスクトップ PC 作業分）

- **技名横のタイプバッジ**: `DamageResultRow.tsx` にタイプ色付きバッジを表示
- **自ステータス上昇ボタン**: `selfStatDrops` と同ロジックで正方向（+1/+2）にも対応
- **新技の実装**: トリックフラワー（確定急所）・アクアステップ・フレアソング・アーマーキャノン・むねんのつるぎ・ジェットパンチ・アクセルロック・ルミナコリジョン・アイスハンマー 等
- **新ポケモン**: アローラキュウコン・ガラルヤドキング（特性「きみょうなくすり」）

---

## V2.2〜V2.5 で実装した主要機能

### V2.2: HPバー可視化 + 最上部サマリーパネル

#### DamageBar の 2 トーン化
- `DamageBar.tsx` に `percentMin` prop を追加
- 淡色（0→percentMax）= 乱数帯、濃色（0→percentMin）= 確定ダメージ帯を重ねて描画
- `getSolidColor()` / `getLightColor()` ヘルパーで KO 状況に応じた色分け

#### 最上部サマリーパネル（DamageSummaryHeader）
- `src/presentation/components/results/DamageSummaryHeader.tsx` を新規作成
- `Calculator.tsx` の 3 カラムグリッド上部に常時表示
- 全技中で `result.max` が最大の技を自動選択して表示
- レイアウト: `攻撃側名 A/C{stat} ── 技名 ──▶ 防御側名 B/D{stat} / HP{hp}`
- DamageBar・残HP範囲・KO ラベルを表示

### V2.3: 乱数ヒストグラム + 実数値視認性向上

#### 乱数ヒストグラム（RollHistogram）
- `DamageResultRow.tsx` 内の `▼乱数` 展開セクションに `RollHistogram` コンポーネントを追加
- 16 段階ロール（85〜100%）を縦棒グラフで可視化（赤=確定KO・橙=2発圏・黄=3発圏・グレー=安全）
- KO閾値を破線で表示、右上に「確定1発: X/15」「2発圏: X/15」を表示
- X 軸ラベル: 85% / 92% / 100%

#### SpSlider 実数値の視認性向上
- `SpSlider.tsx` の実数値表示を `text-xs w-9` → `text-sm w-10 font-semibold` に変更

### V2.4: 耐久調整（逆算）機能

#### FindOptimalSpUseCase
- `src/application/usecases/FindOptimalSpUseCase.ts` を新規作成
- H + B（物理）または H + D（特殊）の SP 最適配分を全列挙する
- アルゴリズム: spDef(0〜32) × defNature(0.9/1.0/1.1) の全組み合わせをイテレート
  - `calculateDamage(HP=9999)` で最大ダメージを算出
  - 二分探索で「HP > maxDmg × hitsToSurvive」を満たす最小 spH を算出
  - `spH + spDef ≤ budget`（budget = 66 − 他ステのSP合計）を満たすものだけ採用
- 結果は totalSp 昇順・remainHp 降順でソート

#### DurabilityPanel
- `src/presentation/components/results/DurabilityPanel.tsx` を新規作成
- `DamageResultRow` の `▼耐久` ボタンで展開
- 1発耐え / 2発耐えトグル
- 現在設定の HP・最大被ダメ・耐え判定（✓/✗）を表示
- 結果テーブル: 計SP・H SP・B/D SP・性格・HP実数・B/D実数・被ダメ・残HP（上位 20 件、最上位を緑ハイライト）

### V2.5: 期待ダメージ表示 + 高急所技データ

#### critChance フィールド追加
- `src/domain/models/Move.ts` と `src/data/schemas/types.ts` に `critChance?: number` を追加
  - 0（省略）= 通常急所 1/16, 1 = 高急所 1/8
- `moves.json` に `critChance: 1` を付与した高急所技 15 件:
  - アクアカッター・エアカッター・エアスラッシュ・クラブハンマー・クロスポイズン
  - ドリルライナー・つじぎり・サイコカッター・はっぱカッター・リーフブレード
  - シャドークロー・ストーンエッジ・あくうせつだん・れんぞくぎり・ブレイズキック

#### 期待ダメージ表示（DamageResultRow）
- DamageBar 直下に「期待: XX.X」行を常時表示
- 命中率 × 急所率加重平均: `hitRate × (critRate × avgCrit + (1−critRate) × avgNormal)`
- 命中 < 100% の場合: 「XX%命中」を右側に表示
- 高急所技の場合: 「急所1/8」バッジ（黄色）を表示
- 変動連続技パネル（VariableMultiHitPanel）の期待ダメに命中率を反映。KO確率は命中時（V5.0.1）

### V2.6: 加算パネルのHPバー統合 + ダメージ分布ヒストグラム

#### 総合累積エリアの刷新
- `DamageAccumPanel.tsx` の独自赤バー → `DamageBar` コンポーネントに置き換え
  - KO 状況に応じた 2 トーン配色（`accumKoResult` を `combinedProb` から構築）
- バー直下に残HP行を追加（個別結果行と同じスタイル）

#### 累積ダメージ分布ヒストグラム（AccumHistogram）
- `DamageAccumPanel.tsx` 内に `AccumHistogram` コンポーネントを新設
- 30 bin で確率密度を可視化
  - HP閾値を赤い破線で表示し、超過 bin は赤、境界 bin は橙、それ以下はグレーで着色
  - 上部に「耐え XX.X%」「KO XX.X%」のサマリ
  - X 軸ラベル: `totalMin` / `HP{value}`（閾値位置）/ `totalMax`
- `totalMin === totalMax`（変動なし）の場合はヒストグラム非表示

#### 新規ドメイン関数
- `KoProbabilityCalc.calcCombinedDamageDistribution(rollSets, offset)` を追加
  - DP で累積ダメージの完全分布を算出し `Map<number, number>` で返す
  - `offset` に定数ダメージ（毒・砂嵐・残飯等の相殺済み値）を渡せる

### V2.7: 総合累積をサマリーヘッダーに統合 + ヒストグラム修正

#### 総合累積の表示位置を移設
- `DamageAccumPanel` の「総合累積」セクション（HPバー・残HP・ヒストグラム）を
  `DamageSummaryHeader` に統合
- 加算パネル側は入力UI（加算リスト・定数ダメ/回復・もうどく）専用に
- サマリーヘッダー内の構造: 総合累積バー + ヒストグラムのみ
  - 最大ダメ技・技名情報・ポケモン名は表示しない
  - 加算がない初期状態では「加算されると結果が表示されます」プレースホルダーを表示

#### ヒストグラムの整数 bin 化（バグ修正）
- 旧実装: `binSize = range / 30`（小数）→ range=14 のような離散分布では
  bin が 0.47 幅になり、15個の値が飛び飛びで 15/30 の空 bin が出て描画が崩れる
- 新実装: `binSize = max(1, round(range / 40))` で整数化
  - range=14 → binSize=1, 15 bins（各値が独自の bin）
  - range=140 → binSize=4, 36 bins
  - range=600 → binSize=15, 41 bins
- ヒストグラムのラベルに「有効 bin 数 / 全 bin 数」を表示

#### ヒストグラム視認性の大幅改善
- コンテナ高さ 48px → 80px
- 線形スケール → **√スケーリング**（小確率 bin も視認可能に）
  - `heightPct = sqrt(prob / maxProb) * 100`
  - ダイナミックレンジが大きい分布（ピーク7% / エッジ0.4% など）でも全 bin が見える
- KO ゾーン背景を淡赤、耐えゾーン背景を淡青で着色（視覚的に境界を即時判別）
- HP閾値線: 破線 → **実線2px + ラベルバッジ** に強化
- **累積KO確率曲線 P(damage ≥ X)** をSVG実線でオーバーレイ
  - 任意の damage 以上となる確率が一目で読める（競プロ向け）
  - 右に進むほど単調減少、HP閾値で KO確率に一致
- バー色: 耐えゾーンを slate → sky に変更（青=耐え、赤=KO で統一）
- 凡例: 色スウォッチ付きで明示

#### 状態管理のリファクタ
- `accumStore` に `constDmg`/`constRec`/`poisonTurns` を追加（以前は DamageAccumPanel のローカル state）
- `useAccumulatedDamage(defenderMaxHp)` フックを新設
  - totals（min/max/pct）/ distribution / combinedProb / accumKoResult を一元計算
  - `DamageSummaryHeader` と `DamageAccumPanel` の両方から利用可能に
- `AccumHistogram.tsx` を独立ファイル化

### V3.0: 総合累積の耐久調整（HP投資最適化）

#### AccumDurabilityPanel
- `DamageSummaryHeader` 下部のトグル（`▼ 耐久調整（HP投資）`）で展開
- **HP SP のみを探索**: 加算リストの技は個別に再計算できない（エントリが攻撃側コンテキストを保持しない）ため、B/D 最適化は行わず H 投資のみ最適化
- もうどく累計は HP に比例するため、spH ごとに再計算（10ターン積みなど極端な場合は「HP増で総被ダメも増える」逆転現象も正しく扱える）
- 表示: 現在の判定 / 必要最小 H SP（緑ハイライト）/ 一定間隔の H 投資量での比較テーブル
- `findOptimalAccumDurability()` ユースケースで列挙
- 備考: B/D 最適化は従来通り個別技の耐久調整パネルを使用

### バグ修正（V3.0 以降）

#### マルチスケイル/ファントムガードのデフォルト自動ON
- `pokemonStore.ts` の `defaultAbilityActivated()` ヘルパーを追加
- HP満タン条件の特性（マルチスケイル・ファントムガード・ばけのかわ）は、計算機が
  「防御側HP満タン前提」のため、ポケモン・特性・メガ進化セット時に `abilityActivated` を
  自動で `true` にする（以前は手動トグルが必要で、半減が適用されないバグがあった）

#### 累積ダメージにおけるマルチスケイル無効化の正確な適用
- `AccumEntry` に `rawRolls/rawMin/rawMax`（素ダメ）と `hadMultiscale` フラグを追加
- 加算時に HP満タン特性が発動中なら `rawRolls = rolls × 2` で素ダメを近似
- `useAccumulatedDamage` で「最初のエントリの最初の1撃のみ半減、2発目以降は素ダメ」に変更
  - 以前は全攻撃が半減されてしまい、総合累積が過小評価されるバグがあった

#### 多段技のマルチスケイル無効化（単一技内の2発目以降）
- `useDamageCalc.ts` の `calcEscalating`: 段階威力型（トリプルアクセル等）で
  2発目以降の `executeDamageCalculation` 呼び出しに `abilityActivated: false` を渡し
  マルチスケイルを無効化
- `useDamageCalc.ts` の通常パス: マルチスケイル発動中なら素ダメ版 `rawResult/rawCritResult` を
  同時計算して `MoveResult` に含める
- `VariableMultiHitPanel`: 変動連続技（つららばり・スケイルショット等）の 2〜5 ヒット表示で
  `hitMin = rolls[0] + rawRolls[0] × (hits - 1)` と「1発目半減 + 2発目以降素ダメ」で計算
- 加算ボタン: `rawResult` を使えるときはそれを素ダメとして採用（×2 近似よりも正確）

#### 固定連続技・おやこあいのマルチスケイル対応
- **固定連続技**（ドラゴンアロー・ダブルウイング 等 `multiHit.type === 'fixed'`）
  - メイン行の表示を **per-hit → 合計ダメージ** に変更
  - `effectiveRolls = rolls[i] + rawRolls[i] × (count - 1)`
  - マルチスケイル発動時は 1発目のみ半減、残りは素ダメで合算
- **おやこあい**（メガガルーラ等）
  - 子ダメ算出元を `rolls`（半減）→ `rawRolls`（素ダメ）に変更
  - 親=1発目半減、子=2発目素ダメの25% で正確に表現
  - `ParentalBondTable` も外から `childRolls` を受け取る形に変更

### V3.1: 総合累積に「急所込み撃破率」を追加

#### 概要
- `DamageSummaryHeader` の総合累積欄に、通常 KO 確率の横に「急所込み X%」を併記
- 各エントリの急所率（1/16 or 1/8）を使って、通常ロールと急所ロールを確率的に混合した KO 確率を算出
- 値が通常と変わらない場合（確定急所エントリのみ・構成により差が出ない等）は非表示

#### データモデル拡張（`AccumEntry`）
- `critRolls` / `rawCritRolls` — 急所ロール（ばけのかわ・おやこあい・固定多段 反映済み / マルチスケイル無効版）
- `critMin/Max` / `rawCritMin/Max` — 急所ロールの上下端
- `critChance` — そのエントリの急所率（0.0625 / 0.125 / 1.0）
- `isForcedCrit` — 急所モードで加算 or 確定急所技（`alwaysCrit`）。急所込み計算で再混合せず `rolls` をそのまま使う

#### 新規計算関数（`KoProbabilityCalc.ts`）
- `AttackRollsWithCrit` 型と `calcCombinedDamageDistributionWithCrit` / `calcCombinedKoProbabilityWithCrit`
- 各攻撃スロットで `(1 - critChance) × 通常ロール分布 + critChance × 急所ロール分布` を畳み込む

#### 実効ロール計算の関数化（`DamageResultRow.tsx`）
- `computeEffectiveRolls()` ヘルパー新設：`rolls/rawRolls` からばけのかわ・おやこあい・固定多段合計を統一適用
- 通常と急所の両方で使うようリファクタ
- `handleAddToAccum` で両者を計算して `AccumEntry` に保存

### 急所ランクシステム（V3.0 以降）

#### CritRank.ts
- `src/domain/calculators/CritRank.ts` を新規作成
- `calcCritChance({ moveCritBonus, attackerAbility, attackerItem, focusEnergyActive })` で急所率を統合計算
- ランクテーブル（Pokemon Champions = Gen 7+ 仕様）: **0→1/24**, +1→1/8, +2→1/2, +3→確定
  - Gen 6 までは 1/16 だったが Gen 7 以降 1/24 に引き下げられた仕様に追従
- ランク加算要素:
  - 高急所技（`move.critChance >= 1`）: +1
  - 特性「きょううん」: +1
  - ピントレンズ / するどいツメ: +1
  - きあいだめ状態（`focusEnergyActive`）: +2
- これらは累積（例: 高急所技 + きあいだめ = ランク3 = 確定急所）

#### pokemonStore に focusEnergyActive 追加
- `focusEnergyActive: boolean`（攻撃側のみ）をストアに追加
- `setFocusEnergyActive(v: boolean)` アクション
- `setPokemon` / `reset` 時に `false` にリセット

#### アイテムデータ追加
- `items.json` に「ピントレンズ」(`scope-lens`) と「するどいツメ」(`razor-claw`) を追加

#### UI
- `PokemonPanel.tsx` の攻撃側に「急所ランク」トグルボタン（きあいだめ +2）を追加
- `DamageResultRow.tsx` のハードコード `1/16` or `1/8` を `calcCritChance()` に置き換え
- 期待ダメージの `critRate` も `calcCritChance()` ベースに統一
- 急所率バッジ: 1/8→黄色「急所1/8」、1/2→橙「急所1/2」、確定→赤「確定急所」

### バグ修正（V3.1 以降）

#### ギルガルド バトルスイッチ: 防御側でフォルム切替時にダメージ計算が更新されないバグ
- `useDamageCalc` の `useEffect` 依存配列に `baseStats` / `types` / `weight` が含まれていなかった
- `setBlade` は `baseStats` を入れ替えるが `effectiveAbility` は `'バトルスイッチ'` のまま変わらないため、旧依存配列ではどのキーも変化せず useEffect が再実行されなかった
- 攻守交代後に防御側でシールド⇔ブレード切替をすると計算が古い baseStats のままになっていた
- 修正: 攻撃側/防御側それぞれに `baseStats` / `types` / `weight` を deps に追加

#### おやこあい: 急所込みKO確率の親・子独立スロット化
- **変更前**: 親+子の合算ロールを1スロットとして急所混合していたため、「片方だけ急所」(約11.7%) が未考慮
- **変更後**: `AccumEntry` に `pbParentRolls/pbParentCritRolls/pbParentRawRolls/pbParentRawCritRolls/pbChildRolls/pbChildCritRolls` を追加
  - `handleAddToAccum` (isParentalBond && !isDisguiseIntact 時) で親・子の単体ロールを個別保存
  - `useAccumulatedDamage` で `pbChildRolls` が存在する場合に2スロット（親・子）へ展開
  - 通常KO確率・ダメージ分布は合算ロール（`e.rolls`）のまま変更なし
- 急所率が高い（きあいだめ等）場合ほど補正効果が大きい

#### スキルリンク特性 + いかさまダイス（準備）
- `KoProbabilityCalc.ts` に新分布定数を追加:
  - `VARIABLE_MULTI_HIT_DIST_SKILL_LINK`: 確定5発（確率1.0）
  - `VARIABLE_MULTI_HIT_DIST_LOADED_DICE`: 4発50% / 5発50%
- `getVariableMultiHitDist(attackerAbility, attackerItem)` helper を追加
  - スキルリンク → 確定5発分布、いかさまダイス → 4/5発分布、それ以外 → 通常2〜5発分布（35%/35%/15%/15%、V5.0.1）
- `calcVariableMultiHitKo` に `dist` パラメータを追加（デフォルト: 通常分布）
  - `minDmg/maxDmg` を分布の最小・最大ヒット数から動的に算出
- `VariableMultiHitPanel` が `dist` prop を受け取り列数を動的に変更（1/2/4列）
- 技名バッジ: スキルリンク→「確定5回」、いかさまダイス→「4〜5回」
- 加算ボタンのデフォルト回数: 変動連続技は分布の最大ヒット数（スキルリンク=5）
- `items.json` に「いかさまダイス」（`loaded-dice`）を追加
- 急所込みKO確率: `usages` 分だけ独立スロットを生成する既存ロジックで正しく処理される（スキルリンク5発=5スロット独立急所判定）

#### エアスラッシュの critChance 誤設定を修正
- エアスラッシュは高怯み技（30%怯み）であり高急所技ではないため `critChance: 1` を削除
- 飛行タイプ高急所技はエアカッターが正しい（設定済み）

#### ハラバリー特性の和訳化
- `abilities.json` / `pokemon.json` の `Electromorphosis` → `でんきにかえる` に変更

#### じゅうでん状態の手動トグル
- 攻撃側パネルに「じゅうでん (×2)」トグルボタンを追加（攻撃側のみ表示）
- `pokemonStore.chargeActive: boolean` / `setChargeActive(v)` を追加
- `DamageCalculator.resolvePower` で `attackerChargeActive && moveType === 'でんき'` のとき威力を 2 倍化
  - エレキスキンによるノーマル→でんき変換後の技にも対応（`resolveMoveType()` 経由で判定）
- `CalculateDamageUseCase` / `FindOptimalSpUseCase` / `DurabilityPanel` / `useDamageCalc` / 攻守交代 `swapStores` すべてに `chargeActive` を伝搬

#### ダメージ乱数を 15 段階 (86〜100%) → 16 段階 (85〜100%) に変更
- 最新パッチで過去作通りの 16 段階乱数へ修正された仕様に追従
- `DamageCalculator.calculateDamage`: ロール生成ループを `r=86..100` → `r=85..100` に変更
- `DamageResult.rolls` のタプル型を 15 要素 → 16 要素に更新
- `useDamageCalc` の段階威力型合算で `summedRolls[14]` → `summedRolls[15]`
- `DamageCalculator` の `max = effectiveRolls[14]` → `effectiveRolls[15]`
- ゼロロール配列（無効タイプ・威力0）を 15 → 16 要素に拡張
- 検証テスト・ラベル・コメントをすべて 16 段階仕様に更新

### V3.3.0: 複数計算状態を保持できるタブバー機能 + データ追加・修正

#### タブバー方式のセッション管理
- ブラウザの複数タブで「計算結果を保持しながら別の計算もする」運用を、アプリ内で完結できるようにした
- 画面上部にブラウザ風のタブバーを表示し、タブをクリックすると計算状態全体
  （攻撃側・防御側・フィールド・累積ダメージ）をまるごと切り替える
  - `＋` で新規タブ（デフォルト盤面）、`×` でタブを閉じる、タブ名をダブルクリックでリネーム
  - メモリ上のみで保持（ページ再読込でリセット = 従来のブラウザタブ運用と同じ挙動）

##### 設計（既存ストアを「ライブ状態」に保つスナップショット方式）
- 既存の `useAttackerStore` / `useDefenderStore` / `useFieldStore` / `useAccumStore` を
  「ライブ（作業中）状態」として維持したまま、タブ切替時に **スナップショット保存 → 復元** する
  - 各コンポーネントは従来どおり同じストアを直接購読するため、UI側の改修は不要
  - `useResultStore` は派生（`useDamageCalc` が自動再計算）のため復元不要
- `src/presentation/store/sessionSnapshot.ts`（新規）
  - `snapshotLiveState()`: ライブストアからスナップショットを取得。配列・オブジェクト
    （`sp`/`ranks`/`statNatures`/`moves`/`movePowers`/`baseStats`/`types`/`entries` の各ロール配列等）
    をすべて深くコピーし、ライブストアと参照を共有させない
  - `restoreState(snap)`: `setState`（マージ）で各ストアへ復元。アクション関数は保持される。
    復元時も再複製しタブ側スナップショットを汚さない
  - `cloneSnapshot()` / `cloneAccumEntry()` で `structuredClone` を使わずフィールド単位で複製
    （`tsconfig` の lib が ES2020 のため）
- `src/presentation/store/sessionStore.ts`（新規）
  - `Tab { id, name, snapshot }` の配列と `activeTabId` を管理
  - `initFirstTab` / `createTab` / `duplicateTab` / `switchTab` / `renameTab` / `closeTab`
  - 切替・新規・複製・クローズ時は必ず現アクティブタブへライブ状態をスナップショット保存してから遷移
  - 新規タブ（`＋`）は追加直前に表示されていたタブの計算状態を複製して開く（計算の継続性）
  - クローズ: 最終1タブは閉じない（×非表示）、アクティブタブを閉じたら左隣へ切替
- `src/presentation/components/session/SessionTabsBar.tsx`（新規）
  - タブUI（クリック切替・ダブルクリックでインラインリネーム・×でクローズ・＋で新規）
  - `Calculator.tsx` の最上部（`DamageSummaryHeader` の上）に配置
- `Calculator.tsx`: 初回マウントの `useEffect` で `initDefaults()` 後に `initFirstTab('タブ 1')` を実行
  （`tabs.length > 0` ガードで StrictMode の二重実行を防止）

#### 攻守交代バグ修正（きあいだめ状態の欠落）
- `Calculator.tsx` の `swapStores` の `pick` に `focusEnergyActive` が欠落しており、
  攻守交代するときあいだめ状態が失われていたのを修正
- 同フィールドはタブのスナップショット対象にも含める

#### データ追加・修正（V3.3.0）
- **技「ダメおし」（Assurance）** に `powerOptions: [60, 120]` を追加
  （相手が既にダメージを受けている場合に威力60→120。しっぺがえし [50,100] と同様の手動選択方式）
- **技「ナイトバースト」（Night Daze）** の威力を 85 → 90 に修正
- **技「うらみつらみ」** を `moves.json` に追加（ゴースト/特殊/威力75/命中100/PP12/非接触）
- **特性「すいほう」をダメージ計算に実装**
  - `abilities.json` には登録済みだったが `DamageCalculator` 側で未処理だった
  - 攻撃側がすいほう → みず技 ×2、防御側がすいほう → ほのお技 ×0.5
    （やけど無効化はダメージ計算外のためスコープ外）
- **ヒスイゾロアーク** を `pokemon.json` に追加
  （ノーマル/ゴースト、特性イリュージョン、H55/A100/B60/C125/D60/S110、体重73.0kg、id=10504）
- **ヌメルゴン** のタイプ誤りを修正（ドラゴン/フェアリー → ドラゴン単タイプ）

### V3.2.0: 急所率修正 + KoProbabilityCalc 拡張

#### ランク0急所率を 1/16 → 1/24 に修正（Gen 7+ 仕様）
- `CritRank.ts` の `CRIT_RANK_TABLE[0]` を `1/16` → `1/24` に変更
- Gen 7（SM）以降の仕様に追従（Pokemon Champions は Gen 9 ベース）
- 関連するコメント・スキーマ定義・UI ツールチップを同時に更新:
  - `src/domain/models/Move.ts`: `critChance` フィールドコメント
  - `src/data/schemas/types.ts`: `critChance` フィールドコメント
  - `src/presentation/store/accumStore.ts`: `critChance` フィールドコメント
  - `src/presentation/components/results/DamageSummaryHeader.tsx`: tooltip 文言

#### KoProbabilityCalc 拡張（将来の変動連続技対応基盤）
- `calcCombinedDamageDistribution` / `calcCombinedKoProbability` のスロット型を
  `number[]` から `number[] | Map<number, number>` に拡張（事前計算済み分布を直接渡せる）
- `AttackSlot` 型を追加（`AttackRollsWithCrit | { precomputed: Map<number, number> }`）
- `calcCombinedDamageDistributionWithCrit` が `AttackSlot[]` を受け付けるよう拡張
- `calcVariableHitsSingleUsageDist(rolls, dist, rawRolls?)` を追加
  - 変動連続技 1 使用分のダメージ分布をヒット数確率で重み付けして計算
- `calcVariableHitsSingleUsageDistWithCrit(rolls, critRolls, critChance, dist, ...)` を追加
  - 同・急所込み版（各発で独立に急所判定）
- `AccumEntry` に `variableHitDist?: { hits: number; prob: number }[]` を追加（オプション）
- 累積パネルの `×N` はヒット数の意味を維持（個別に発数指定可能）

### V3.1.5 以降: pkdx クロスチェック

#### pkdx クロスチェックで発見・修正したバグ

**バグ1: フィールド補正が乱数より後に適用されていた**
- 修正前: `applyOtherModifiers` 内で各ロールに `pokeRound(d * 1.3)` を適用（乱数 r=89/90/91/95/97/99 で 1 ダメージ低く出る）
- 修正後: `applyFieldModifier()` を新設し、乱数より前に damage_base へ round5(5325) で適用
- 修正により Gen8+ / Showdown の canonical 挙動と一致
- 影響: エレキ/グラス/サイコ（+30%）と グラス×じしん/サイコ×ドラゴン/ミスト×ドラゴン（-50%）

**バグ2: はたきおとすの`special: "knock-off"`が未実装**
- `SpecialMoveCalc.ts` に `'knock-off'` ケースが存在せず、`powerOptions` も未設定
- 修正: `special` タグを `null` に戻し、`powerOptions: [65, 97]` を追加
- 相手の持ち物有無に応じてユーザーが手動で選択できるように

**バグ3: やけっぱち / アクロバットで条件付き威力が UI から選択不可**
- やけっぱち: HP半分以下で威力2倍 → `powerOptions: [75, 150]` を追加
- アクロバット: 持ち物なしで威力2倍 → `powerOptions: [55, 110]` を追加

**バグ4: ハードプレスの威力が `null` で計算に乗っていなかった**
- HP満タンの相手で威力100、相手のHP割合に応じて減少する鋼タイプ技
- `power: 100`（デフォルト = 満タン基準）に修正し、`powerOptions: [25, 50, 75, 100]` を追加

#### pkdx クロスチェックテスト
- `tests/domain/pkdxCrossCheck.test.ts` を新設
- pkdx v0.4.12 の e2e_scenarios_test.mbt に記載された golden 値を
  このプロジェクトの `calculateDamage()` に通した結果と比較
- ウェザーボール in はれ: min=114 / max=135（pkdx と完全一致）
- エレキフィールド中のでんき技: 16 ロール全てが pkdx と一致
- STAB / タイプ相性 / 急所 / 壁 / いろめがね もすべて一致

#### pkdx との既知の差分
- **つけあがる の基準**: pkdx は `def_rank_up_count`（相手のランク）、
  このプロジェクトは `attackerRankModifiers`（自分のランク）で計算
  → このプロジェクト側が canonical（Stored Power / Power Trip は Gen7+ で「自分のランク上昇数」基準）

#### データ修正（V3.1.5 以降）
- **メガキラフロル** を `pokemon-mega.json` に追加（いわ/どく、特性てきおうりょく、H83/A90/B105/C150/D96/S101、体重45.0kg）
- **メガチリーン** を `pokemon-mega.json` に追加（エスパー/はがね、特性ふゆう、H75/A50/B110/C135/D120/S65、体重8.0kg）
- **ジジーロン** を `pokemon.json` に追加（ノーマル/ドラゴン、特性ぎゃくじょう/そうしょく/ノーてんき、H78/A60/B85/C135/D91/S36、体重185.0kg、id=780）
- **ダダリン**（id:781）の日本語名が「ジジーロン」と誤記されていたのを修正
- **メガジジーロン** を `pokemon-mega.json` に追加（特性ぎゃくじょう、H78/A85/B110/C160/D116/S36、体重240.5kg）
- **メガエアームド** を `pokemon-mega.json` に追加（はがね/ひこう、特性すじがねいり、H65/A140/B110/C40/D100/S110、体重40.4kg）
- **メガウツボット** を `pokemon-mega.json` に追加（くさ/どく、特性とびだすなかみ、H80/A125/B85/C135/D95/S70、体重125.5kg）
- **メガルチャブル** を `pokemon-mega.json` に追加（かくとう/ひこう、特性ノーガード、H78/A137/B100/C74/D93/S118、体重25.0kg）
- **特性「ぎゃくじょう」「とびだすなかみ」** を `abilities.json` に追加
- **ドゲザン** を `moves.json` に追加（あく物理・威力85・必中・切る属性）
- **ひけん・ちえなみ** を `moves.json` に追加（あく物理・威力65・命中90・PP16・接触/切る属性、ヒスイダイケンキの専用技。まきびし設置効果はダメージ計算外）
- **はめつのひかり** を `moves.json` に追加（フェアリー特殊・威力140・命中90・PP8、反動フラグあり）
- **英語表記の特性を日本語化**: `Stamina` → `じきゅうりょく`、`Stalwart` → `すじがねいり`、`Toxic Debris` → `どくげしょう`、`Zero to Hero` → `マイティチェンジ`
  - 影響ポケモン: ブリジュラス・ドンカラス・バンバドロ・ジュラルドン・キラフロル
  - `abilities.json` の `name` フィールドと `pokemon.json` の `abilities` 配列の両方を修正
- **特性「あついしぼう」をダメージ計算に実装**
  - `abilities.json` には登録済みだったが `DamageCalculator` 側で未処理のため計算結果に反映されていなかった
  - 防御側があついしぼうのとき、ほのお/こおり技を 0.5 倍（もふもふの直後にロジック追加）
- **ヒスイダイケンキ** を `pokemon.json` に追加（みず/あく、特性げきりゅう/きれあじ、H90/A108/B80/C100/D65/S85、体重58.2kg、id=10503）
- **ヒスイウインディ** を `pokemon.json` に追加（ほのお/いわ、特性いかく/もらいび/いしあたま、H95/A115/B80/C95/D80/S90、体重168.0kg、id=10059。V3.21.3、特性は V3.21.4 で修正）
- **ヒスイバクフーン** を `pokemon.json` に追加（ほのお/ゴースト、特性もうか/おみとおし、H73/A84/B78/C119/D85/S95、体重69.8kg、id=10502）
- **ひゃっきやこう** の威力修正: 60→65、`special: "hex"` → `null`、`powerOptions: [65, 130]` を追加（たたりめと同様の手動選択方式で相手の状態異常時2倍に対応）
- **特性「きれあじ」をダメージ計算に実装**
  - `abilities.json` には登録済みだったが `DamageCalculator` 側で未処理のため計算結果に反映されていなかった
  - 攻撃側がきれあじのとき、切る属性技（`flags.slice`）の威力を 1.5 倍
- **特性「メガランチャー」を実装・日本語化**
  - `abilities.json` の `name` が英語表記のままだった（"Mega Launcher" → "メガランチャー"）
  - `pokemon.json` のクラブ系列も同様に修正
  - 攻撃側がメガランチャーのとき、はどう属性技（`flags.pulse`）の威力を 1.5 倍
- **特性「きもったま」をダメージ計算に実装**
  - `abilities.json` には登録済みだったが `DamageCalculator` 側で未処理のため、ゴーストタイプにノーマル/かくとう技が当たらないままだった
  - 攻撃側がきもったまでノーマル/かくとう技を使うとき、`effectiveDefenderTypes` からゴーストを除外してタイプ相性を計算
- **半減実（タイプ半減きのみ）の大規模修正**
  - `items.json` の日本語名と英語名の対応が大半で誤っていた
    - 例: ヤチェのみ（こおり半減）が `リリバのみ` と誤記、ヨプのみ（かくとう半減）が `チイラのみ` と誤記、など計 11 件
  - `DamageCalculator.ts` の `halfBerries` マップも同じ誤対応を踏襲しており、半減効果が誤った日本語名でしかトリガーされなかった
  - **カシブのみ（ゴースト半減）** が完全に欠落していたため追加
  - **ホズのみ（ノーマル半減）** はノーマル技に対し「効果抜群でなくても」発動するため、判定に専用分岐を追加
  - 対応 18 種（Pokémon Champions の名称体系に準拠）: オッカ(ほのお)/イトケ(みず)/ソクノ(でんき)/リンド(くさ)/ヤチェ(こおり)/ヨプ(かくとう)/ビアー(どく)/シュカ(じめん)/バコウ(ひこう)/ウタン(エスパー)/タンガ(むし)/ヨロギ(いわ)/カシブ(ゴースト)/ハバン(ドラゴン)/ナモ(あく)/リリバ(はがね)/ロゼル(フェアリー)/ホズ(ノーマル)
    - **注**: 本家ポケモン本編とは一部の日本語名・タイプ対応が異なる（例: 本編「ヨアギ→ヨロギ」「ホズのみははがね→ノーマル」「ジャポのみ→ホズのみに置換」）

#### 半減実の消費仕様（連続技・おやこあい対応）
- **仕様**: 半減実は1発目のヒット時に発動・消費 → 2発目以降は無効
- **修正前**: `applyOtherModifiers` が呼ばれるたびに半減実を適用するため、おやこあい・連続技・累積使用すべてで半減効果が継続するバグ
- **修正後**:
  - `DamageCalcInput` に `skipHalfBerry?: boolean` フラグを追加。`true` のとき半減実をスキップ
  - `wouldHalfBerryActivate(item, moveType, typeEff)` ヘルパーを export し、`useDamageCalc` から発動有無を判定
  - `useDamageCalc.ts` で 半減実発動時 OR マルチスケイル発動時 に「2発目以降」用の `rawResult` を生成（`skipHalfBerry: true` + `abilityActivated: false`）
  - `DamageResultRow.tsx` の `hadMultiscale` フラグを「1発目限定効果が発動中」に意味拡張（HP満タン特性 OR 半減実）
  - 既存の `rawRolls` パスを介して、固定/変動/段階威力連続技・おやこあいの子・累積2発目以降 すべてに正しく適用される
- 既知の制限: 累積で「2番目以降のエントリで初めて半減実が発動するシナリオ」は未対応（マルチスケイルの既存制限と同様）

#### タイプ強化アイテム
- **シルクのスカーフ** (silk-scarf, ノーマル+20%) を `items.json` に追加し、`DamageCalculator` の `typeBoostItems` にも登録
- 既存バグ修正: `typeBoostItems` の みずタイプ強化キーが `'しんかいのキバ'` になっていたが、`items.json` には `しんぴのしずく` しか登録されていないため、みず強化アイテムの効果が常時不発だった → `'しんぴのしずく': 'みず'` に修正

#### くだけるよろい: 連続技・おやこあいの Bランク累積低下対応
- **仕様**: 物理技が当たるたびに防御側 B ランクが -1（最大 -6 まで）
- **escalating 連続技**（トリプルアクセル等）: `useDamageCalc` の `calcEscalating` 内で
  `withWeakArmorDrop(hitInput, idx)` を適用（idx発目にBランクをidx段階下げる）
- **fixed 連続技**（ドラゴンアロー等）: `useDamageCalc` が各発個別結果 `weakArmorPerHitResults` /
  `weakArmorCritPerHitResults` を計算して `MoveResult` に格納
  - `DamageResultRow.tsx` の `computeEffectiveRolls` でこれを優先使用して合算
  - KO確率も合算ロールから `calcKoProbability` で再計算
- **variable 連続技**（つららばり・スケイルショット・ロックブラスト等）:
  最大5発の各発で B-0 / B-1 / B-2 / B-3 / B-4 と段階的にランク低下を反映
  - `useDamageCalc` が `rawResult`（B-1）に加え `weakArmorVariableRawResults`（B-2, B-3, B-4）
    を追加計算して `MoveResult` に格納
  - `KoProbabilityCalc.calcKoProbabilityForNHits` と `calcVariableMultiHitKo` の `rawRolls` を
    `number[] | number[][]` に拡張し、per-hit ロールを受け取れるよう改修
  - `VariableMultiHitPanel` が `weakArmorRawRollsByHit` を受け取り、ヒット数別ダメージ範囲・
    KO確率・期待ダメをすべて段階低下込みで再計算
  - **急所込み加重平均**: `calcVariableMultiHitKoWithCrit` を新設し、各発で独立に
    `critChance` で通常/急所ロールを加重混合 → ヒット数分布で加重平均。
    `VariableMultiHitPanel` が `critRolls` / `rawCritRolls` / `weakArmorRawCritRollsByHit` /
    `critChance` を受け取り、急所率が `0 < critChance < 1` のとき
    「期待KO確率（急所込み）」行を追加表示する
- **おやこあい** (おやこあい): `rawResult`（子ヒット用素ダメ）を
  `withWeakArmorDrop(subsequentInput, 1)` で計算 → 子ロールが自動的に Bランク-1 を反映
- **単発技**: 変化なし（1発目はランク低下前のBで計算するのが正しい仕様）
- **abilityActivated トグルは不要**: くだけるよろいはHP条件がないため、特性名の一致と
  `move.category === '物理'` のみで発動判定する
- 実装ファイル: `useDamageCalc.ts`、`resultStore.ts`、`DamageResultRow.tsx`、
  `DamageResultArea.tsx`、`KoProbabilityCalc.ts`

#### じきゅうりょく: 連続技・おやこあいの Bランク累積上昇対応
- **仕様**: 攻撃を受けるたびに防御側 B ランクが +1（最大 +6 まで）
- Defランク上昇は物理ダメージにのみ影響するため、ダメージ計算には**物理技のみ**反映
  （特殊技でも本来の特性は発動するが、ダメージは変わらない）
- くだけるよろいと同じ多段技対応経路（escalating / fixed / variable / おやこあい）に**符号反転**で乗せる
  - `defenderStamina = effectiveAbility === 'じきゅうりょく' && category === '物理'`
  - 共通フラグ `hasPerHitDefShift = defenderWeakArmor || defenderStamina`
  - 共通ヘルパー `withPerHitDefShift(input, drops)` が `defender.ranks.def` に
    `defenderWeakArmor → -drops`、`defenderStamina → +drops` を加算
- **escalating**（トリプルアクセル等）: 1発目=B+0, 2発目=B+1, 3発目=B+2 で
  威力上昇とランク上昇が同時進行 → 後発の威力増加が部分的にランク上昇で打ち消される
- **fixed**（ドラゴンアロー: 3発）: 各発 B+0 / +1 / +2 で計算し合算
- **variable**（スケイルショット 等）: B+0 〜 B+4 までの per-hit 結果を生成
  - 既存の `weakArmorVariableRawResults` 配列に B+2/+3/+4 が入る形で再利用
- **おやこあい**: 子ヒットは `withPerHitDefShift(subsequentInput, 1)` 経由で B+1 反映
- **abilityActivated トグルは不要**: HP条件がないため特性名一致と物理判定だけで発動
- リファクタ: 元の `withWeakArmorDrop` を `withPerHitDefShift` にリネーム。
  `MoveResult` 側の `weakArmorPerHitResults` 等のフィールド名は両特性共用のまま据え置き
  （内部実装が両ケースを生成）

#### 固定多段技の加算バグ修正（ドラゴンアロー等）
- **バグ**: `handleAddToAccum` が `effectiveRolls`（N発合算）を `usages=1` で加算していたため、
  累積DPが「合算ダメージ1回分」として扱い、分布が不正確だった
- **修正**: `multiHit.type === 'fixed' && count > 1 && !isDisguiseIntact` を検出し、
  - `rolls`（1発分の per-hit ロール）を加算エントリの `rolls` として使用
  - `usages = multiHit.count`（ヒット数）を設定（ドラゴンアローなら2）
  - じきゅうりょく/くだけるよろい発動時: `activeRawResult.rolls`（B±1の2発目ロール）を
    `rawRolls` として保存し、`hadMultiscale=true` でDPに伝達
    → 1発目はB±0、2発目はB±1で各スロットを独立計算
  - ばけのかわ発動時は従来通り合算（効果なし発を除いた残発分）で保存

#### イルカマン マイティチェンジ対応
- **バグ**: 特性名が英語表記 `Zero to Hero` のままで、フォルム変更後の種族値が反映されていなかった
- **修正**:
  - `abilities.json` / `pokemon.json` の特性名を `マイティチェンジ` に和訳
  - `pokemonStore.ts` に `isMighty: boolean` と `setMighty(enable: boolean)` を追加
    （`setBlade` と同じパターン）
  - ナイーブ → マイティ切替時に `baseStats` を `{hp:100, atk:160, def:97, spa:106, spd:87, spe:100}` に上書き
  - マイティ → ナイーブ切替時は `PokemonRepository.findById(pokemonId)` から元の種族値を復元
  - `setPokemon` / `reset` で `isMighty: false` にリセット
  - `Calculator.tsx` の `swapStores` の `pick` に `isMighty` を追加
  - `PokemonPanel.tsx` で `effectiveAbility === 'マイティチェンジ'` 時にフォルム切替ボタンを表示

### V3.5.0: 累積に「痛み分け（Pain Split）」挟みを実装（2セグメント分割DP）

#### 概要
- 攻撃側が複数回技を撃つ間に防御側が痛み分けを挟むケースを累積パネルで再現可能に
- 痛み分け = 攻撃側現在HPと防御側現在HPの合計を2で割って両者をその値にする
- 加算リストの各エントリ右側に **「+痛み分け」ボタン** を追加。クリックでそのエントリ直後に痛み分けカード（攻撃側HP入力欄＋削除ボタン）が出現
- 同じエントリに複数回挿入可・複数の異なるエントリに挿入可
- エントリ削除時は連動する痛み分けも自動削除
- タブ間のスナップショットにも `painSplits` を含めて保持

#### 実装アプローチ：2セグメント分割DP
- 痛み分け挿入位置で DP を N+1 セグメントに分割
- 各セグメント末尾で残HP分布を `floor((attackerHp + remainHp) / 2)` で変換し、次セグメントの初期分布として渡す
- 通常 KO 確率・急所込み KO 確率の両方に対応

#### 新規/拡張関数（`KoProbabilityCalc.ts`）
- `applyPainSplitToDmgDist(dmgDist, defenderMaxHp, attackerCurrentHp)`：累積ダメージ分布を痛み分けで変換
- `calcCombinedDamageDistribution(rollSets, init)` / `calcCombinedDamageDistributionWithCrit(attacks, init)`：第2引数の `offset: number` を `init: number | Map<number, number>` に拡張（後方互換維持）。セグメント連結時は前セグメント終端の分布をそのまま初期分布として渡せる

#### データモデル拡張（`accumStore.ts`）
- 新しい `PainSplit { id, afterEntryId, attackerHp }` 型
- `painSplits: PainSplit[]` フィールド
- アクション: `addPainSplit / removePainSplit / setPainSplitAttackerHp`
- `removeEntry` で `painSplits.filter(p => p.afterEntryId !== id)` も連動
- `clearEntries` で `painSplits` も初期化

#### フック改修（`useAccumulatedDamage.ts`）
- エントリ走査時、`painSplitsByEntryId` Map を引いて該当エントリ末尾でセグメントを切る
- セグメント順次 DP 実行 → 末尾で `applyPainSplitToDmgDist` 適用 → 次セグメントへ
- `totalMin/Max` は最終分布の key 範囲から取得（旧: `moveMin + totalConst` は痛み分けで残HPが変動するため使えない）

#### UI（`DamageAccumPanel.tsx`）
- 攻撃側ストアから `calculateHP(baseStats.hp, sp.hp)` で攻撃側最大HPを算出 → 痛み分け挿入時のデフォルト値・「最大{HP}」表示に使用
- 痛み分けカードは accent 色のボーダー・背景で視覚的にエントリと区別

#### スナップショット（`sessionSnapshot.ts`）
- `AccumSnapshot.painSplits: PainSplit[]` を追加
- `cloneAccumSnapshot` で深いコピー、`snapshotLiveState` / `restoreState` も対応

#### テスト（`KoProbabilityCalc.test.ts`）
- 7件追加：
  - 単一ダメージ点 / 攻撃側HP<残HPで追加ダメ / 複数点の分布変換
  - newRemain が defenderMaxHp で上限クランプ
  - 既に瀕死キー (dmg≥defenderMaxHp) は残HP=0扱い
  - 2セグメント分割で「攻撃→痛み分け→攻撃」が機能する end-to-end
  - 初期分布として Map を受け取る `calcCombinedDamageDistribution`

### V3.6.0: バトルシーケンス（2D同時分布シミュレーション）

#### 概要
- 攻撃側が複数ターン技を撃つ間に、防御側の反撃（被ダメ）・痛み分け・定数ダメ/回復を挟む多ターンシナリオを、**(攻撃側HP, 防御側HP) の同時確率分布**を時系列で変換してシミュレートする
- 例: 控目CSメガゲンガー vs 腕白HD特化カバルドン
  - T1: 鬼火（防御側火傷）→ カバルドンの地震を耐える（被ダメ）
  - T2: 痛み分け（両HP平均化で回復＆与ダメ）→ さらに地震を耐える
  - T3: 祟り目（威力130）でカバルドンを撃破できるか？
- 出力: **防御側撃破確率 / 攻撃側生存確率 / 両者生存確率** と、各ステップ後の攻守残HP範囲

#### コアエンジン（`src/domain/calculators/BattleSequenceCalc.ts`）
- `runBattleSequence(events, attackerMaxHp, defenderMaxHp, opts)` が 2D DP を実行
- 状態 = `Map<number, number>`（key = `aHP * (defenderMaxHp+1) + dHP`、両者HP>0 のマスのみ live）
- 防御側0以下 → `koProb`（吸収）、攻撃側0以下 → `faintProb`（吸収）。move 順で各イベントが一方向のため同時瀕死は起きず、`koProb + faintProb + bothAlive = 1` が常に成立
- イベント種別: `attack`（与ダメ）/`incoming`（被ダメ）/`painSplit`/`defenderConst`/`attackerConst`/`defenderRecover`/`attackerRecover`
- 痛み分け: 各マスで `floor((aHP + dHP) / 2)` に両者を均す（同時分布なので正確）
- `DmgDist = number[] | Map<number, number>`（一様ロール or 事前計算分布）

#### 被ダメの自動計算（攻守入替）
- `useBattleSequence` フック（`src/presentation/hooks/useBattleSequence.ts`）
  - `attack` ステップ: `resultStore` の既存計算結果（powerOptions・特性等反映済み）からロール取得
  - `incoming` ステップ: 攻撃側↔防御側を入れ替えて `executeDamageCalculation` を呼び、防御側の技による被ダメロールを算出（**防御側の火傷による物理半減も自然に反映**）
  - 防御側の `powerOptions`（たたりめ等）・確定急所も解決
- 各ステップ後の周辺HP分布・累積撃破/瀕死確率を返す

#### データモデル（`src/presentation/store/battleSequenceStore.ts`）
- `SeqStep { id, kind, moveName?, crit?, amount? }` の順序付きリスト
- `enabled` / `attackerStartHp` / `defenderStartHp`（null = 最大HP）
- アクション: `addStep / removeStep / updateStep / moveStep(±1) / clear / setStartHp`

#### UI（`src/presentation/components/results/BattleSequencePanel.tsx`）
- `Calculator.tsx` の中央カラム（`DamageResultArea` の下）に配置
- 有効トグル・開始HP入力・ステップ並べ替え（↑↓）・追加ボタン群
- 結果: 撃破/生存/両者生存の確率サマリ + ステップ別の攻守残HP範囲・累積確率テーブル

#### スナップショット（`sessionSnapshot.ts`）
- `BattleSequenceSnapshot` を `SessionSnapshot` に追加し、タブ切替・複製で保持

#### テスト（`tests/domain/BattleSequenceCalc.test.ts`）
- 9件: 単発KO・乱数半分KO・被ダメ生存・痛み分けの回復/減衰・定数ダメ・攻守同時確率分離・確率分割整合性（`ko+faint+bothAlive=1`）

### V3.6.1: 吸収技（ドレイン）のバトルシーケンス対応

#### 概要
- ドレインパンチ・ギガドレイン・きゅうけつ・ドレインキッス等の吸収技を、バトルシーケンスで「与ダメ＋回復」として同時シミュレート
- 2D同時分布DPの利点を活かし、攻撃イベントで**1ロールごとに防御側ダメージと攻撃側回復を同時適用**

#### データ拡張
- `Move.ts` / `schemas/types.ts` の `MoveRecord` に `drain?: number`（与ダメに対する回復率）を追加
- `moves.json` の吸収技8件に付与:
  - 0.5: すいとる・メガドレイン・ギガドレイン・ドレインパンチ・きゅうけつ・ウッドホーン・パラボラチャージ
  - 0.75: ドレインキッス

#### エンジン（`BattleSequenceCalc.ts`）
- `attack` / `incoming` イベントに `drain?: number` を追加
- `attack` + drain: 各ロールで `actual = min(roll, 防御側残HP)` → 攻撃側を `floor(actual × drain)`（最低1）回復（最大HPクランプ）
  - 防御側KO時は koProb 吸収（撃破済みのため回復不要）
- `incoming` + drain: 相手（防御側）が被ダメに応じて回復（相手が吸収技を使うケース）

#### フック（`useBattleSequence.ts`）
- `attack` / `incoming` ステップ解決時に `MoveRepository.findByName(moveName).drain` を読み取りイベントへ伝搬
- ラベルに「（吸収50%）」「（相手吸収75%）」を表示

#### テスト
- `BattleSequenceCalc.test.ts` に5件追加（回復・最大HPクランプ・実ダメージクランプ・相手吸収・回復で被ダメを耐える対照テスト）

### V3.7.0: 総合累積とバトルシーケンスのエンジン統合 + UI単一パネル化

#### 概要
- 「総合累積」と「バトルシーケンス」を**単一の2D同時分布エンジン（`BattleSequenceCalc`）**に統合
- 総合累積は「攻撃側HPを固定（被ダメなし）した2Dシーケンスの特殊ケース」として再実装
- UIは中央カラムに「ダメージ進行」セクションとして累積＋シーケンスを1ブロックに統合

#### エンジン統合（段階1）
- `BattleSequenceCalc.ts`:
  - `painSplit` イベントに `attackerHp?` を追加。指定時は防御側のみ `floor((attackerHp+dHP)/2)` に変換し攻撃側HPは不変（=総合累積モード）
  - `extractDefenderDamageDistribution(result, defenderMaxHp)` を追加：結果から防御側累積ダメージ分布を導出（生存マスは残HPから、撃破マスはしきい値 `defenderMaxHp` に集約＝オーバーキルの裾は畳む「簡潔優先」）
- `useAccumulatedDamage.ts` を全面書き換え：
  - 累積エントリ→ `SeqEvent[]`（通常パス／急所込みパス）を構築し `runBattleSequence` を2回実行
  - 定数ダメ/回復・もうどくは先頭に `defenderConst`/`defenderRecover` として適用
  - 痛み分けはエントリ末尾に `painSplit(attackerHp)` を挿入
  - マルチスケイル・半減実・おやこあい（親子分割）・変動連続技加重・確定急所/急所モードは事前計算Map（`mixToMap` / `calcVariableHitsSingleUsageDist(WithCrit)`）でイベント化
  - 出力（`distribution` / `combinedProb` / `combinedProbWithCrit` / `totalMin/Max`）は防御側周辺分布と `defenderKoProb` から導出
- **仕様改善**: 痛み分けを挟む累積で「途中で防御側HPが0→痛み分けで回復」する場合、旧実装は最終ダメージ判定のため復活しうるバグ的挙動だったが、2Dエンジンは撃破を終端扱いするため物理的に正確化（痛み分けなしの通常累積は完全一致）
- **簡潔優先の影響**: ヒストグラム/`totalMax` の maxHP超オーバーキル裾は撃破しきい値に集約（撃破率 P(≥maxHP) は厳密に保持）

#### UI統合（段階2）
- `DamageProgressionSection.tsx`（新規）：総合累積（`DamageAccumPanel`）＋バトルシーケンス（`BattleSequencePanel`）を「ダメージ進行」見出しで1ブロックに統合
- `DamageResultArea` がこのセクションを描画。`Calculator.tsx` から独立配置の `BattleSequencePanel` を撤去

#### テスト
- `BattleSequenceCalc.test.ts` に3件追加（1D primitive `calcCombinedKoProbability` との一致 / `extractDefenderDamageDistribution` / `attackerHp` 指定痛み分け）

### V5.0.4: Showdown の差分台帳に基づくデータ修正（2027-01-01）

- Showdown `056e823` の正規 ID にメガシンカ 9件を合わせ、メガニャオニクス（オス）の名前を `Meowstic-M-Mega` に修正。
- 通常ザシアン（888）をフェアリー単タイプに修正。フェアリー・はがねのけんのおう（10188）を計算用の別フォルムとして収録。
- ドラゴンハンマーの威力を100に修正。台帳 D19 の Showdown と `@smogon/calc` Champions の全16ロールと一致。
- 最大PP 5件を Champions の `calculatePP` に合わせた。`Past` は標準ルールでの使用可否を示す。
- 台帳19件のうち17件を修正。通常ゲッコウガと通常イワンコの特性は専用フォルムとの関係から据え置き。根拠は `debug.md` 参照。

### V5.0.3: フィールド・天候依存の威力変動技の修正（2026-12-25）

- ワイドフォース（サイコ・使用者接地 ×1.5）とミストバースト（ミスト・使用者接地 ×1.5）は威力段階の 6144、ソーラービーム / ソーラーブレード（あめ・すなあらし・ゆき ×0.5、メガソーラー除外）は 2048 として `terrainWeatherBasePowerMod` で他の威力補正と連結する。
- ライジングボルトはエレキフィールドかつ受ける側接地で基本威力 140。威力選択より場の条件を優先する。受ける側の接地は `resolveDefenderGroundedForTerrain` で判定する。
- 表示威力は `resolveDisplayBasePower`（`result.basePower`）で倍率反映後の値を返す。アイアンローラーはフィールドなしで `failed`。

### V5.0.2: 威力未設定技・すばやさ・体重依存技の修正（2026-12-24）

- 固定・HP依存・反射・一撃必殺は `FixedDamage.ts` で相性無効、失敗、入力待ちを区別。技枠のHPは単発専用。進行は時点HP、反射は本体への最終ヒットを使う。累積は同じ計算結果を再利用する。
- はきだす・プレゼントは `powerOptions`、なげつけるは `flingPower`、ふくろだたきは段階威力型。技枠の `moveInputs` は個体登録では初期化し、セッションと個体タブで深く複製する。
- かるわざは既定OFF、スロースタートは既定ON。おいかぜは攻守別で、被ダメ時と攻守交代時に向きを入れ替える。

- エレキボールは `electro-ball`、ヒートスタンプは `heavy-slam`。ジャイロボールは比率計算の切り捨て後に1を加え、上限150。
- `SpecialMoveCalc.ts` の実効すばやさ・体重を計算と技スロットの説明で共有。防御側の技は使用者を attacker として両者の状態を入れ替える。
- `damage/paradox.ts` にこだいかっせい・クォークチャージの共通判定を分離。すばやさには場の天候を使う。対象外の仕様は `debug.md` 参照。

### V5.0.1: 変動連続技の撃破率修正（2026-12-23）

- 標準分布を 7/20, 7/20, 3/20, 3/20 に統一。保存済みの旧標準分布はセッション復元時に移行。
- パネル・技行・ヘッダー・累積/進行の加重KOは命中時。期待ダメは全乱数平均×命中率（急所は各発で混合）。
- 技行はばけのかわ非発動時に1発分の範囲と1使用の加重KOを表示。詳細は `debug.md`。

### V5.0.0: 残課題解消・UX/UI 大規模リデザイン・全5層リファクタリング（2026-12-19）

- **Phase 1（残課題4項目の解消）**:
  - **被ダメ側のドレイン・反動**: `incoming` イベントで防御側の吸収技・反動技・いのちのたま・ごつごつメットによる防御側 HP 変動と相打ち・きのみ発動を 2D 同時分布 DP に統合
  - **固定連続技のターン境界進行**: 固定連続技を `multiHit` として 1 ターン内にまとめ、ターン末処理（定数ダメージ/回復・はんすう/しゅうかく・きょけんとつげき解除）を正確なターン境界で適用。旧保存データからの自動移行も実装
  - **タイプ強化アイテムの JSON 移行**: `src/data/json/items.json` を正本とし、`scripts/generate-item-boosts.mjs` で `src/domain/constants/itemTypeBoost.ts` を生成。`tests/data/data-integrity.test.ts` で全件整合を検証
  - **GitHub Actions Node 24 対応**: `.github/workflows/ci.yml`・`deploy.yml` のアクション更新により Node 20 非推奨警告を解消
- **Phase 2（UX/UI 大規模リデザイン、`docs/v5.0.0-ux-ui-design.md`）**:
  - ダメージ進行パネル・結果ヘッダー・タイムライン・常時効果/きのみタブの情報階層を再整理し、WCAG AA コントラスト基準へ対応
  - `QuickAddBar`・`RowActionMenu`・`HelpPopover` を導入し、自動効果ゴースト行を `AutoEffectGhostRow` に統合（旧 `PassiveGhostRow` / `SubstituteGhostRow` を置換）
- **Phase 3（全5層大規模リファクタリング、`docs/v5.0.0-refactoring-plan.md`）**:
  - **Domain**: `DamageCalculator`（`calculators/damage/`）、`BattleSequenceCalc`（`calculators/sequence/`）、`PassiveEffect`（`models/passive/`）、`PassiveEffectExpansion`（`calculators/passive/`）へ分割。ESLint で Domain から他4層への静的 import を禁止
  - **Application / Data / Infrastructure**: `moveHitInputs.ts` 分離、4リポジトリ検索を `repositories/nameSearch.ts` に統合、`__APP_VERSION__` を `src/infrastructure/version.ts` 内に閉じ込め
  - **Presentation**: `useBattleSequence`（`battleSequence/`）、`PokemonPanel`（`panel/`）、`MegaToggle`（`MegaToggleView.tsx`＋`megaFormLabel.ts`＋再公開バレル）、`DamageResultRow`（`damageRow/`）、`EventRow`（`eventRow/`）、`pokemonStore`（`pokemon/`）、`sessionSnapshot`（`session/`）へ分割し、ESLint 警告 0 件を達成
- テスト: **76 ファイル・1,638 テスト全件合格**（`@smogon/calc` 542 件・`pkdx` 10 件を含む）

### V4.1.0: 技によるタイプ消失（はねやすめ・もえつきる・でんこうそうげき）（2026-12-13）

- **ドメイン** `src/domain/calculators/TypeLoss.ts`: `applyTypeLoss(types, { roostActive, burnedUp, doubleShocked })`（Showdown `setType` / `roost.onType` / `getTypes` 準拠）。もえつきる・でんこうそうげき は該当タイプを取り除く（単タイプは空配列＝タイプなし）。はねやすめ は ひこう を取り除き、ひこう単は ノーマル（先に「タイプなし」枠があれば ノーマル にならない）。変化がなければ同一参照を返す。`TYPE_LOSS_MOVES`（技名 → フラグ）
- **方式**: ストアの `types` を「消失適用済みの実効タイプ」として保つ（計算エンジン・ユースケースは無変更。接地判定・相性・タイプ一致・常時効果・バッジがすべて追従）。`pokemonStore.roostActive / burnedUp / doubleShocked` と `setTypeLoss(key, v)`（`resolveDerivedFields` で本来のタイプを引き直して再適用）。`resolveDerivedFields` 自体が `applyTypeLoss` を適用するため、タブ復元・ポケモンタブ切替でも状態が保たれる
- リセット: `COMMON_RESET_FIELDS`（ポケモン変更）。`setMega` / `setMegaForm` は `burnedUp` / `doubleShocked` を解除（フォルムチェンジでタイプが戻る）し、`roostActive` は維持。スナップショット（旧データは false）・`swapStores`・`buildLibraryStore`（正規化で false）に伝搬
- **UI**: `PokemonPanel` の「タイプ変化」行（攻守両方。該当タイプを持つか消失中のときだけ各ボタンを表示）
- **ダメージ進行** `useBattleSequence`: `afterTypeLossMove` が attack（`moveName`）後の `seqAttacker`、incoming 後の `seqDefender` から該当タイプを除く。`toBaseBattleState` はストアの 3 フラグ、`toMegaBattleState` は `roostActive` のみ適用（メガシンカで元に戻る）
- 制限: 加算済みの与ダメは加算時のタイプで固定。はねやすめ の「そのターンだけ」の自動管理はなし（トグルで手動）。テラスタルは対象外
- テスト: `tests/domain/TypeLoss.test.ts`（13 件）、`tests/presentation/typeLossSequence.test.tsx`（2 件）

### V4.0.1: 日本語内部データの公式和名突合（2026-12-09）

- PokeAPI の `*_names.csv`（ja-Hrkt）と性格・特性・技・持ち物・ポケモン全件を英名キーで突合し、不一致を修正
- **性格**（`natureModifiers.ts` の `NATURE_TABLE` / `natures.json`）: がんじょう → **わんぱく**（Impish, B↑C↓）、旧わんぱく → **のうてんき**（Lax, B↑D↓）
- **特性**: バリアフリー（旧スクリーンクリーナー）/ ぎたい（旧ミミクリー）/ てつのトゲ（旧てつのとげ、重複統合）。誤エントリ「いのちがけ = Aftermath」を削除。フェアリースキン・ファントムガードの重複を統合（英名 Pixilate / Shadow Shield）
- **ポケモン**: フレフワン（旧アロマティース）/ バケッチャ（旧カボチャン）。**持ち物**: きせきのタネ / ようせいジュエル（`DamageCalculator` のタイプ強化・ジュエルのマップは旧表記もレガシーキーとして残す）
- 意図的に据え置き: `Gのちから` / `3ぼんのや`（公式は全角）、メテノ（Showdown の基本種＝コア値）、フォルム名付きの種族名、Champions 独自特性の英名
- `data-integrity.test.ts` の「公式和名との整合（V4.0.1）」で性格25種の全表・特性名の重複なし・修正名をピン留め

### V4.0.0 追補: きずなへんげゲッコウガ（2026-12-03、バージョン据え置きでデプロイ）

- **仕様の根拠**: Showdown の `champions` mod で `greninjabond` は使用可（`greninjaash` は Illegal）。`battlebond` は上書きなし＝第 9 世代仕様（技で相手を倒すと A・C・S +1、1 試合 1 回。フォルム変化・みずしゅりけん強化なし）。攻略サイトでは Champions のゲッコウガの特性に きずなへんげ が載っておらず、ゲーム内での裏付けは未確認
- **データ**: `pokemon.json` に id=10116「ゲッコウガ(きずなへんげ)」（`Greninja-Bond`、特性 きずなへんげ のみ、`megaEvolutionKey: mega-greninja`）。id=658 の特性は げきりゅう／へんげんじざい に変更。`abilities.json` の calcTag は `battle-bond`
- **メガの共有**: `PokemonRepository` が構築時に「自分の id を `basePokemonId` に持つメガが無く、`megaEvolutionKey` を持つ種族」へ共有メガを登録する（`megaEvolutionKey` をコードが参照するのはここが初めて。現データで該当するのは 10116 のみ）。`resolveDerivedFields` のメガ所属判定も `basePokemonId === pokemonId` から `availableMegas` のキー一致に変更（保存タブ復元時に 10116 のメガ状態が落ちないため）
- **状態**: `pokemonStore.battleBondTriggered` / `battleBondApplied { atk, spa, spe }` / `setBattleBondTriggered(v)`。ON は A・C・S を `min(6, +1)` し実際に加算できた分を `battleBondApplied` に記録、OFF は記録分だけ引く（+6 で ON → OFF しても元に戻る。間に手動でランクを変えても加算分だけ戻す）。`COMMON_RESET_FIELDS` でリセット、`setAbility` で きずなへんげ 以外にすると OFF 経由で解除、`setMega` / `setMegaForm` では維持。スナップショット（旧データは false）・`swapStores`・`buildLibraryStore`（正規化で false）に伝搬
- **UI**: `PokemonPanel` で `abilityName === 'きずなへんげ'`（基本特性で判定＝メガシンカ後も表示）のとき攻守両パネルに「きずなへんげ発動（A・C・S +1）」トグル。エンジン変更なし（ランク経由）
- **制限**: ダメージ進行の時系列に「発動」イベントは無い。加算済みの攻撃は加算時点のランクで固定されるため、「攻撃を加算 → トグル ON → 次の攻撃を加算」の順で表現する
- テスト: `tests/presentation/battleBond.test.tsx`（14 件）、`data-integrity.test.ts`

### V4.0.0 追補: 補正段階の 4096 連結化と @smogon/calc クロスチェック（2026-12-02、バージョン据え置きで同日デプロイ）

- **背景**: 威力段階の補正（テクニシャン等）を乱数後の最終ダメージに逐次掛けていたため ±1〜2 ずれる乱数があった。`DamageCalculator.ts` を本編（Showdown / @smogon/calc `gen789`）と同じ段階構造に再構成した。公開 API（`calculateDamage` / `DamageCalcInput` / `DamageResult`）は不変
- **連結**: `chainModifiers(mods)`（`M = ((M × mod + 2048) >> 12)`、初期値 4096）で段階ごとに連結し、1 回だけ `pokeRound(value × M / 4096)`
- **威力段階** `collectBasePowerMods(input, basePower, ctx)` → `resolvePower` が `max(1, pokeRound)`:
  6144 = Gのちから・テクニシャン（**解決後の**基本威力 ≤ 60）・メガランチャー・がんじょうあご・はがねのせいしん・きれあじ・ねつぼうそう / 8192 = どくぼうそう（Champions）・じゅうでん / 5325 = ちからずく・すなのちから・かたいツメ・パンクロック（攻撃側）・フィールド強化 / 4915 = スキン・すてみ・てつのこぶし・タイプ強化アイテム / 2048 = フィールド軽減 / 5448 = フェアリーオーラ / 5120 = かんそうはだ / そうだいしょう `SUPREME_OVERLORD_MODS` / 4505 = ちからのハチマキ・ものしりメガネ / 4506 = パンチグローブ
- **攻撃段階** `resolveAtk`: はりきり は連結前に直接 `pokeRound(×1.5)`。6144 = サンパワー・こんじょう・ピンチ特性・もらいび・ほのおのたてがみ・りゅうのあぎと・いわはこび・こだわり系 / 8192 = はりこみ・すいほう（攻撃側）・ちからもち/ヨガパワー・でんきだま / 5325 = トランジスタ・パラドックス特性 / 2048 = あついしぼう・すいほう（防御側）・たいねつ（受け手側の onSourceModifyAtk）/ 3072 = わざわい系。ピンチ特性・もらいび は**変換後の技タイプ**で判定
- **防御段階** `resolveDef`: すなあらしの岩 D・ゆきの氷 B は連結前に直接 `pokeRound(×1.5)`。6144 = ふしぎなうろこ・くさのけがわ・しんかのきせき・とつげきチョッキ / 8192 = ファーコート / 3072 = わざわい系 / 5325 = パラドックス特性
- **乱数前後**: 基礎ダメージ → 天候 → 急所 → 乱数 → タイプ一致 → 相性（`applyTypeEffectiveness`）→ やけど（変更なし）
- **最終補正** `collectFinalMods` を 1 回だけ連結: 2048 = 壁・マルチスケイル/ファントムガード・もふもふ/はどうのぼうご（接触）・パンクロック（防御側）・こおりのりんぷん・半減実 / 8192 = いろめがね・もふもふ（ほのお）/ 3072 = フィルター・ハードロック / 4915 = たつじんのおび / 5324 = いのちのたま / メトロノーム（持ち物）`METRONOME_ITEM_MODS`。その後に きょけんとつげき ×2 → まもる貫通 ×0.25 → 最低 1
- **フィールド補正は威力段階へ移動**（旧 `applyFieldModifier` は廃止。V3.1.5 で「乱数前の damage_base に適用」とした記述は過去のもの）。Showdown と @smogon/calc の両方が `onBasePower` 5325/4096 で一致するため。`pkdxCrossCheck.test.ts` のエレキフィールドの期待値は 51..60 → 50..59 に更新（威力 `pokeRound(50×5325/4096)=65`、基礎 `⌊⌊22×65×200/100⌋/50⌋+2=59`）。pkdx とは既知の差分
- **かたやぶり系**（`isMoldBreaker`）の貫通対象を Showdown の breakable に合わせて拡大: マルチスケイル・フィルター・ハードロック・もふもふ・あついしぼう・たいねつ・すいほう・かんそうはだ・ふしぎなうろこ（ファントムガード は貫通されない）。ふゆう の受け手はフィールド軽減でも接地扱い
- **修正されたバグ**: もふもふ の接触半減を「防御 ×0.5」で実装しておりダメージが 2 倍になっていた／テクニシャンを素の `move.power` で判定していた／メトロノーム（持ち物）を威力に掛けていた
- **クロスチェック** `tests/domain/smogonCrossCheck.test.ts`: `@smogon/calc`（devDependency。本番バンドルには入らない）と 571 ケースで 16 ロール完全一致。SP → 努力値は「SP 0 → 0、SP ≥ 1 → 8·SP − 4（Lv50・個体値 31）」で実数値一致を先に確認。技データ（分類・タイプ・フラグ・追加効果・反動）が食い違う技はハーネスが失敗させる。**新しい補正を足すときはこのテストの表に 1 行追加する**
  - 比較対象外（ファイル末尾にコメント）: どくぼうそう ×2・まもる貫通（Champions 固有）、きょけんとつげき、パラドックス特性の防御側（@smogon/calc 5324 / Showdown 5325。エンジンは 5325）、フィールド無しの だいちのはどう＋スキン、とびひざげり＋すてみ・ドラゴンクロー＋きれあじ（技データの差）
- **残る差分**: きょけんとつげき ×2 は Showdown では最終補正の連結内（いのちのたま 等と同時だと 1 ずれうる）／同一段階に 3 つ以上の補正があるときの連結順は @smogon/calc 順（Showdown の優先度順と理論上 ±1）／連続技・おやこあい等は `calculateDamage` 経由で追従するが @smogon/calc との直接比較は単発技のみ

### V4.0.0: レギュレーション M-D 対応（2026-12-02）

#### Showdown `champions` mod との全件突合（12/2 実施）
- 一次情報: Showdown の `data/mods/champions/{moves,abilities,items,learnsets,formats-data,scripts,conditions}.ts`（M-D 対応済み。pokedex は本体を使用）と `config/formats.ts`。`[Gen 9 Champions] BSS Reg M-D` は banlist なし、Reg M-C の banlist（Adrenaline Orb / Assault Vest / Choice Band / Choice Specs / Flame Orb / Mirror Herb / Toxic Orb / Weakness Policy と Heatranite / Latiasite / Latiosite / Tatsugirinite）が **M-D の新規解禁分**
- 使用可否は `mod_champions_formats-data.ts`（`tier: "Illegal"` / `isNonstandard` 以外）。使用可能 381 フォルムのうち未収録だった 11 匹＋メガケケンカニを追加。種族値・タイプ・体重・特性の差分は 0 件
- **データ追加**: アローラライチュウ(10100)・ガラルヤドラン(10165)・パルデアケンタロス 3 種(10250〜10252)・カクレオン(352)・ヒヤッキー(516)・パンプジン 3 サイズ(10030〜10032、既存 711 は「パンプジン(ふつうのサイズ)」に改名)・ヒスイクレベース(10243)、`mega-crabominable`、持ち物 かえんだま・どくどくだま・ビビリだま、特性 クイックドロウ・へんしょく、技 18 件（CHANGELOG 参照）
- **技の差分修正**: 威力（ほのおのムチ 90・であいがしら 100・Gのちから 90・ラスターパージ/ミストボール 95・バリアーラッシュ 90・かげぬい 90・トロピカルキック 85）、クラブハンマー 命中 95、ゆきなだれ 優先度 −4、クロスチョップ・ゴッドバード・きりさく `critChance: 1`、ワイルドボルト 反動 1/4、せいちょう くさ・ねむる エスパー、各種フラグ（bullet / pulse / slice / contact / bite / sound）、インファイト・ばかぢから・アームハンマーの `selfStatDrop(s)`、威力選択 `powerOptions`（ふんか・しおふき・ドラゴンエナジー・にぎりつぶす・ライジングボルト・りんしょう・どくばりセンボン・きまぐレーザー）、英名（おはかまいり=Last Respects・うらみつらみ=Bitter Malice・ドラゴンアロー=Dragon Darts・フレアソング=Torch Song）
- **PP 規則**: Champions の PP は `calculatePP = (基礎PP / 5 + 1) × 4`（基礎 PP は 20 で頭打ち、mod の `pp` 上書きを適用後）＝ **5 → 8、10 → 12、15 → 16、20 以上 → 20**。旧データは基礎 10 を 16 としていた約 70 件を修正（altema の技一覧の例とも一致）。Champions 非合法（Past）の 5 技は未修正
- **特性名**: みえないこぶし → ふかしのこぶし、いかりのツボ → いかりのつぼ（重複エントリ削除）、サージサーファー → サーフテール。Z-A 特性の英名と calcTag を Showdown 表記へ（Mega Sol / Dragonize / Eelevate / Fire Mane / Special Order。**とくじょう の英名は Special Order**）

#### エンジン（12/2 追加分）
- **どくぼうそう / ねつぼうそう**: `DamageCalculator.resolvePower` の威力段階倍率（じゅうでん と同じ枠で連結し 1 回だけ `pokeRound`）。どくぼうそう = どく/もうどく ∧ 物理 → ×2（champions mod `toxicboost` は chainModify(2)。本編は 1.5）、ねつぼうそう = やけど ∧ 特殊 → ×1.5
- **スキン特性の一元化**: `MoveResolution.SKIN_ABILITY_TYPES` / `resolveSkinType(ability)`（フェアリー・スカイ・エレキ・フリーズ・**ドラゴンスキン**）。タイプ解決と ×1.2 の両方が参照。ウェザーボールには ×1.2 を乗せない（Showdown `noModifyType`）。フィールド無しの だいちのはどう は従来どおり変換・×1.2 あり（既存テストでピン留め。Showdown では対象外＝既知の差分）
- **メガソーラー**: `resolveEffectiveWeather({ weather, attackerAbility })`（`defenderAbility` 引数を削除）。晴れ扱いは持ち主自身の技の天候補正と ウェザーボール のみ（Showdown `Pokemon#effectiveWeather` の `battle.activePokemon?.hasAbility('megasol')`）。サンパワー・こだいかっせい・すなのちから・すなあらし/ゆきの防御補正は `field.weather` で判定
- **まもる貫通**: `isProtectPiercingActive(ability, activated, move)`（かんつうドリル / ふかしのこぶし ∧ 発動トグル ∧ 接触技）→ すべての最終補正の後に `applyModifier4096(d, 1024)`（×0.25）。`PokemonPanel.ACTIVATABLE_ABILITIES` に「まもる貫通（接触技 ×0.25）」（既定オフ）
- **丸め**: `applyTypeEffectiveness(d, typeEff)`（抜群は段ごとに正確に ×2、いまひとつは段ごとに `floor(d/2)`。旧実装の `pokeRound(d × 0.25)` は端数 .75 で +1）、`applyModifier4096(value, modifier)`（Showdown `battle.modify` と同じ `floor((floor(v·m) + 2047) / 4096)`）で いのちのたま 5324・たつじんのおび 4915。タイプ相性は `resolveMoveTypeEffectiveness(moveType, special, defenderTypes)` でロール外で 1 回だけ解決
- **フライングプレス**（`special: 'flying-press'`）: 相性 = かくとう × ひこう。技タイプは かくとう のまま（STAB・特性・持ち物・半減実の種類は かくとう）
- **シェルアームズ**（`special: 'shell-side-arm'`）: `src/domain/calculators/ShellSideArm.ts`（`resolveShellSideArmCategory` / `resolveShellSideArm` / `isShellSideArmPhysical`）。`floor(floor(floor(22 × 90 × A) / B) / 50)` と特殊側を、ランク込み・補正なしの実数値で比較し、物理が大きければ 物理＋接触（同値は特殊）。`CalculateDamageUseCase.prepareMoveForCalculation` が 1 回だけ解決（解決済みは再判定しない）。`CalculatedMoveResult.shellSideArmPhysical` → 結果行「物理化」バッジ、加算時は `AttackPayload.contact = true` を保存し `makeIsContactAttack` が優先
- **しおづけ**: `PASSIVE_PRESETS` の `saltCure` 1/16・`saltCureWeak`（みず/はがね）1/8（champions mod）
- テスト: `tests/domain/RegMDEngine.test.ts`（34 件）、`tests/application/ShellSideArm.test.ts`（10 件）、`tests/application/RegMDIntegration.test.ts`（収録データとエンジンの配線 4 件）、`data-integrity.test.ts` の `Reg.M-D data`

#### 既知の差分・未対応（V4.0.0 時点）
- ダブルバトルの範囲技補正 ×0.75 は未対応（シングル前提）
- シェルアームズの被ダメ（`incoming`）側は ゴツゴツメット の接触判定が技データのまま（非接触扱い）
- オーラぐるま のタイプ変化（モルペコ はらぺこもよう → あく）は未対応。ビビリだま・クイックドロウ・へんしょく・とびだすハバネロ は名前のみ
- 収録しているが Champions では使えないもの（ポケモン約 560・技約 130・持ち物約 65。パンチグローブ・いかさまダイス・しんかのきせき・ブーストエナジー・混乱実 等）は絞り込んでいない（上位互換として残す）
- 変化技 28 件（とける・ちからをすいとる 等）は未収録（ダメージ計算に影響しないため）

#### 11/30 までの準備分（もらいび引き継ぎ・みずがため・みがわり・すじがねいり）


- **公式確定分のみ収録**: 新規 24 匹・新メガ 4 種のうち、発表済みは ヒードラン／ヘイラッシャ／シャリタツ（いずれも収録済みだった）と メガヒードラン／メガシャリタツ のみ。残り 21 匹・メガ 2 種は未発表のため未対応（推測で追加しない）
- データ: `mega-heatran`（みずがため）/ `mega-tatsugiri`（とくじょう）、特性 とくじょう（Special Order / `special-order`）、技 マグマストーム・いっちょうあがり、12/2 命中調整 5 技、こおりのいぶき・すいりゅうれんだ の `alwaysCrit`
- **もらいび引き継ぎ**: `pokemonStore.flashFireBoosted`（ほのお威力アップ状態の唯一の持ち主。特性がもらいびの間は `abilityActivated` と同値）。`setMega` / `setMegaForm` で保持、`setPokemon` / `setAbility` / `reset` で解除。計算へは `isFlashFireCarried(store)` = `flashFireBoosted && abilityName === 'もらいび' && effectiveAbility !== 'もらいび'` を `attackerFlashFireBoosted` として渡し、`DamageCalculator.isFlashFireBoostActive()` が従来経路（もらいび＋発動トグル）と合わせて ×1.5 を 1 回だけ適用。`megaEvolve` イベントの前は基本形態＋もらいび、後はメガ特性＋引き継ぎフラグ。スナップショット・`swapStores`・`buildLibraryStore`（正規化で false）対応。旧保存タブは `effectiveAbility === 'もらいび' && abilityActivated` から導出
- **みずがため**: `CalculateMoveResultsUseCase.withPerHitDefShift` に追加（防御側 みずがため ∧ 解決後タイプが みず ∧ 防御で受ける技 → 前ヒット 1 回ごとに B+2、±6 でクランプ）。現行データでは確定急所でない物理みず連続技が無いため、実質おやこあいの子ヒットで効く
- **みがわりモデル（ダメージ進行）**:
  - イベント: `ProgressionEvent { kind: 'substitute'; side }`（`eventInsertActions` に「＋みがわり（防御側/攻撃側）」）。ターン計上・はんすう/しゅうかくのターン境界・きょけんとつげき状態の終了は `setupTurn` と同じ扱い（その側が技を使った 1 ターン）
  - エンジン（`BattleSequenceCalc.ts`）: `SeqEvent { kind: 'substitute'; side }` と `attack` / `multiHit` / `incoming` の `bypassSubstitute?`。作成は状態ごとに判定（既に身代わりあり → 失敗 / 現在HP ≤ floor(最大HP/4) → 失敗 / それ以外は HP −c・身代わりHP = c、その側のきのみ判定）。`applyAttackRoll`（attack と multiHit 各ヒットで共有）と `applyIncomingRoll` が「身代わりあり ∧ 非貫通 → dealt = min(roll, 身代わりHP) を身代わりから引く。本体 HP 不変・撃破なし・受け手のきのみ判定なし。吸収/反動は dealt 基準」を処理
  - 状態キー: `((((aHP·stride + dHP)·dUnit + dState)·aUnit + aState)·dSubUnit + dSub)·aSubUnit + aSub`。`*SubUnit` はその側に `substitute` イベントがあれば floor(最大HP/4)+1、無ければ 1（従来キーに完全退化＝みがわり無しの数値は不変。旧エンジンとのランダム 300 シナリオ比較で一致確認済み）
  - ステップ統計 `SeqStepResult.substitute?: { defender, attacker }`（`upProb` / `minHp` / `maxHp` / `createdProb` / `failedProb` / `failedExistingProb` / `brokenProb` / `hitProb` / `bypassedProb`、確率は分布全体に対する絶対質量。`substitute` イベントが無い時系列では undefined）
  - 貫通判定: `AttackPayload.bypassesSubstitute`（`buildAttackPayload` が加算時の攻撃側実効特性と技から `resolveSubstituteBypass` で保存。未保存の旧データは `moveName` の音技判定のみ）。`incoming` は計算時点の防御側実効特性（メガタイミング考慮）で判定。`expandAttackEvent.resolveAttackBypassesSubstitute`
  - フック: 攻撃側みがわりは `hasSequenceImpact` = true で統合パス、防御側のみは攻撃側HP固定パスにも `substitute(defender)` を流す（両フックの KO 確率・分布一致をテストで保証）
  - UI: `EventRow` のみがわり行（「HP −X（最大HPの1/4）→ 身代わりHP X」）、`SubstituteGhostRow.tsx` / `substituteGhostText.ts`（自動行）、`SequenceResultPanel` の 🛡 バッジ、`AccumExportButton`
  - `sessionSnapshot` は復元時に未知のイベント種別を除去する（将来の種別追加で旧ビルドがクラッシュしないため）
  - 既知の制限: (a) 被ダメの連続技は合算 1 ロールのため、攻撃側の身代わり破壊後のあふれヒットは未対応 (b) ゴツゴツメットの常時効果は身代わりが受けた接触技でも課金される (c) 保存ロールに織り込み済みの初撃限定効果（マルチスケイル・半減実・ばけのかわ）は身代わりが初撃を受けてもそのまま適用 (d) 防御側みがわりも 1 ターンとして数えるため、同一ターン内の行動として扱いたい場合は常時効果の回数を調整する
  - テスト: `tests/domain/SubstituteSequence.test.ts`（24 件）、`tests/presentation/substituteTimeline.test.tsx`（16 件）、`eventInsertMenu.test.ts`
- **すじがねいり（みがわり無視）**: `src/domain/calculators/SubstituteBypass.ts` が みがわり貫通の唯一の判定元。`SUBSTITUTE_BYPASS_ABILITIES`（すりぬけ・すじがねいり）、`SCREEN_BYPASS_ABILITIES`（すりぬけのみ）、`resolveSubstituteBypass({ attackerAbility, move })` → `{ bypass, reason: 'ability' | 'sound' | null, detail }`、`ignoresScreens(ability)`。単発の結果行では `DamageResultRow` の「みがわり貫通」バッジ（「防御ランク無視」の隣、`title` に理由）で示し、ダメージ進行の みがわり モデル（上記）もこのモジュールを参照する。同時に すりぬけ の壁無視を `applyOtherModifiers` の壁補正（急所と同じ条件）に追加。テスト: `tests/domain/SubstituteBypass.test.ts` / `InfiltratorScreens.test.ts` / `tests/presentation/substituteBypassBadge.test.tsx`
- `scripts/check-regulation-roster.mjs <名簿> [--showdown <dir>]`: 名簿（1 行 1 件、`mega:` / `item:` / `move:` 接頭辞、`#` コメント）から未収録・Showdown との差分・習得技の収録漏れを出力。未収録があれば終了コード 1。Showdown の `pokedex.ts` / `moves.ts` / `learnsets.ts` は `raw.githubusercontent.com/smogon/pokemon-showdown/master/data/` から取得
- テスト: `tests/domain/FlashFireCarry.test.ts`、`tests/application/WaterCompaction.test.ts`、`tests/presentation/flashFireCarry.test.tsx`、`data-integrity.test.ts` の `Reg.M-D data`
- 新レギュレーション時の手順: ① Showdown の `data/mods/champions/` と `config/formats.ts` を取得 → ② formats-data の使用可能種・技・持ち物をリポジトリと突合（`scripts/check-regulation-roster.mjs` も利用可）→ ③ 未収録分を追加し `Reg.M-D data` 相当のテストにピン留め → ④ バージョン採番・CHANGELOG 確定 → ⑤ main マージ
- 既知の未対応: とくじょうの特攻 +1 は自動適用しない（もらいび が はれ時の ウェザーボール に乗らない問題は補正段階の再構成で解消）

### V3.21.6: ルガルガンの3フォルム（2026-11-15）

- 既存 id=745「ルガルガン」を **ルガルガン(まひるのすがた)**（`Lycanroc-Midday`）に改名し、**ルガルガン(まよなかのすがた)**（id=10126、`Lycanroc-Midnight`、H85/A115/B75/C55/D75/S82、するどいめ/やるき/ノーガード）と **ルガルガン(たそがれのすがた)**（id=10152、`Lycanroc-Dusk`、H75/A117/B65/C55/D65/S110、かたいツメ）を追加。命名はポワルン・ストリンダー等と同じ「種族名(フォルム名)」形式。id は PokeAPI のフォルム id。`data-integrity.test.ts` で3フォルムとフォルム名なし表記の不在をピン留め

### V3.21.3〜V3.21.5: ヒスイウインディ関連の収録（2026-11-08）

- **V3.21.3** ヒスイウインディ（Arcanine-Hisui, id=10059）を `pokemon.json` に追加。**V3.21.4** で隠れ特性を いわはこび → **いしあたま** に修正（いわはこび はオトシドリ）
- **V3.21.5** 技「だいふんげき」（Raging Fury）を `moves.json` に追加: ほのお／物理／120／命中100／PP 10 → Champions 換算 12（V4.0.0 で 16 から修正）、`flags.contact: false`、`special: null`、`hasSecondaryEffect` なし（自分の混乱は Sheer Force 対象外）。2〜3ターン固定行動＋終了後混乱はダメージ計算外。`ja.json` に `"raging fury"`、`data-integrity.test.ts` にピン留め。ヒスイウインディ以外にも ゴウカザル・エンブオー・バクフーン・エンテイ 等が習得（本ツールは技の習得制限を持たないため、どのポケモンでも選択可能）

### V3.21.2: きのみ発動の時系列表示（2026-11-05）

- **背景**: きのみ（オボン/混乱実）はエンジンの状態機械で消費されるため、時系列にもステップ表にも「いつ発動したか」が出なかった。発動は乱数依存（連続技では途中ヒットでも起きる）なので「ステップごとの発動確率＋回復量」として可視化する
- **エンジン**（`BattleSequenceCalc.ts`）: `SeqStepResult.berry?: { defender, attacker }` に `triggerProb / healExpected / rearmProb / cudProb`（`SeqStepBerryStats`）。`triggerD/triggerA` が処理中の状態の確率質量を受け取り、発動時にステップ単位の集計へ加算（attack/multiHit 各ヒット・incoming・painSplit・const・leechSeed・開始時の全呼び出し元）。ターン境界のはんすう再回復は `triggerProb` と `cudProb` に、しゅうかく再装填は `p×harvestChance` を `rearmProb` に、`rearmBerry` は消費済み質量を `rearmProb` に計上。開始HPでの即時発動はステップ0に帰属。`BattleSequenceResult.berrySummary?`（側ごと `expectedTriggers / healExpected`）。きのみ未設定なら両フィールドとも `undefined`（既存の step 比較テストに影響なし）
- **フック**（`useBattleSequence.ts`）: 各エンジンステップの帰属イベント id を追跡し、`berryRowsByEventId: Record<eventId | '__start__' | '__trailing__', BerryGhostItem[]>` と `berrySummary` を返す。きのみ設定があれば `showSequence` が false でも `result` を計算（表の自動表示条件は不変）
- **UI**: `BerryGhostRow.tsx`（`PassiveGhostRow` と同じ淡色＋「自動」バッジ、ボタンなし）を各イベントの常時効果ゴースト行の直後と開始/末尾位置に描画。`🍒 オボン/混乱実（防御側）+45 ─ 発動 73.2%`、`はんすう再回復 X%`、`しゅうかく再装填 X%` / `リサイクル再装填 X%`。ツールチップに期待回復・連続技途中注記。`SequenceResultPanel` のステップラベルに `🍒防 73%` バッジ、表上部に `🍒 きのみ: 防御側 期待発動 0.73回 / 期待回復 32.9`。`AccumExportButton` のテキスト出力にも同位置で行を追加。文言ヘルパーは `berryGhostText.ts`
- 注意: きのみ行は通常パス（急所混合なし）の結果。きのみ名は設定に持たないため常に「オボン/混乱実」表記
- テスト: `BattleSequenceCalc.test.ts`（+10）、`tests/presentation/berryTimeline.test.tsx`（新規8件）

### V3.21.0: 連続技途中のきのみ発動（ヒット単位エンジン）と開始HPの累積反映（2026-10-13）

#### エンジン: `multiHit` イベント（`BattleSequenceCalc.ts`）
- `{ kind: 'multiHit'; hits: DmgDist[]; hitCountDist?: {hits, prob}[]; drain?; recoil?; drainBoosted?; noTurnBoundary? }`。`hits[k]` = k+1 発目の分布、`hitCountDist` 省略時は全発命中（固定/段階/おやこあい）、指定時（変動連続技）は最大ヒット数分の `hits` と P(n発)
- `applyAttackRoll` に 1ロール分の処理（ダメージ→吸収/反動→撃破/瀕死バケット→両側きのみ判定）を共通化し、`attack` と `multiHit` の各ヒットで共有
- `applyMultiHit`: 同時分布全体に対してヒット連鎖DPを実行。n発目の後に P(n)/P(≥n) の質量を出力へ分岐し、残りを次ヒットへ（cur の質量は p·P(≥k+1) の不変量）。途中撃破はそこで打ち切り（以降のヒット・吸収・反動は発生しない）。ターン境界はイベント後に1回
- `collapseMultiHitDist(hits, hitCountDist?)`: ヒット間に何も起きない前提で合算分布へ畳む（等価性テスト用）

#### ペイロード / 展開
- `AttackPayload.perHitRolls / perHitRawRolls / perHitCritRolls / perHitRawCritRolls`（index=ヒット。raw は 2 回目以降の使用で用いる初撃非半減版）。`buildAttackPayload` が escalating（`perHitResults`）・fixed（くだけるよろい per-hit）・variable（`weakArmorVariableRawRollsByHit`）・おやこあい（親/子）から充填。`sessionSnapshot.cloneProgressionEvent` で深いコピー
- `expandAttackEvent`: 使用ごとに per-hit データがあれば `multiHit` を1件（旧 `pb*` のみ / 旧 variable も再構築）、なければ従来の `attack`。初撃のみ `firstHitFixedDamage` 加算 / `firstHitNullified` 置換。急所パスは各ヒットを `mixToMap` で独立混合し `crit.length === normal.length === usages` を保証（`useBattleSequence` の `critPerUsage` 比率を廃止）
- **固定連続技の ×N は「使用回数」に統一**（既定 ×1、ラベル「(N発)」）。`rolls/min/max` は 1 使用分の N 発合計。旧データ（usages=ヒット数・per-hit なし）は従来展開
- 挙動変化: 各ヒットの乱数・急所が独立（従来は同一インデックス合算）。ばけのかわは fixed/escalating/おやこあい でもヒット単位（初回使用のみ初撃無効）
- 範囲外: トリプルアクセルの発ごとの命中率、固定技 2 回目以降使用でのランク継続変化

#### 開始HPの累積反映（`useAccumulatedDamage.ts`）
- 攻撃側HP固定パスにも `defenderStartHp` を初期HPとして渡す（従来は被ダメ等がない構成で「防 開始HP」が無視されていた）。きのみのしきい値・撃破判定が開始HP基準になる
- テスト: `BattleSequenceCalc.test.ts`（+8: 等価性・途中発動・途中撃破・吸収・ターン境界・攻撃側きのみ）、`buildAttackPayload.test.ts`（+11）、`sessionSnapshot.test.ts`（+1）、`useAccumulatedDamage.test.ts`（+4: 防御側オボン1D経路・境界・usages間・開始HP）

### V3.20.0: 未実装特性の実装・フィールド接地判定・常時効果の精度向上（2026-10-13）

#### 特性10件（`DamageCalculator.ts`）
- **ステータス別補正の基盤**: `SpecialMoveResult.effectiveAtkStat`（atk/def/spa/spd）と `effectiveAtkOwner`（attacker/defender）を追加。`resolveAtk` が「どのステータスを誰のものとして参照しているか」を把握できるようになり、ボディプレス（自分のB）・イカサマ（相手のA）でも正しい側・正しいステータスに補正が乗る
- **こおりのりんぷん**: `applyOtherModifiers` で特殊技 ×0.5（`defenderAbilitySuppressed` でかたやぶり貫通）
- **トランジスタ（×1.3, Gen 9）/ りゅうのあぎと（×1.5）/ いわはこび（×1.5）**: `resolveAtk` の攻撃実数値補正。自分の A/C を参照する技のみ（Showdown の ModifyAtk/ModifySpA と同じ枠）
- **こだいかっせい / クォークチャージ**: `resolveParadoxBoostStat(rawStats)` でランク補正前の最大ステータスを決定（同値は A>B>C>D>S）。`isParadoxAbilityActive` = 手動トグル ∨ ブーストエナジー ∨（晴れ / エレキ）。攻撃側は `atkStat` 一致で ×1.3、防御側は `effectiveDefStat` 一致で ×1.3。`DamageCalcInput.attackerRawStats / defenderRawStats` を `CalculateDamageUseCase` が `ranks: {}` で計算して渡す（省略時はランク込み実数値で代用）。`PokemonPanel.ACTIVATABLE_ABILITIES` にトグルを追加
- **わざわい系**: `RUIN_ABILITY_BY_STAT`（atk=おふだ, def=つるぎ, spa=うつわ, spd=たま）と `ruinMultiplier(stat, ownerAbility, otherAbility)`。持ち主以外が該当特性を持ち、持ち主が同特性でなければ ×0.75。かたやぶりでは貫通されない
- テスト: `tests/domain/StatAbilities.test.ts`（24件）。倍率検証は「ステータス直書きの参照入力」との rolls 完全一致で行う

#### フィールド補正の接地判定
- `applyFieldModifier(damage, moveType, terrain, moveName, attackerGrounded, defenderGrounded)`: 強化（×1.3）は使用者接地が条件、軽減（ミストのドラゴン / グラスのじしん・じならし・マグニチュード）は受け手接地が条件
- 使用者側は既存の `resolveInputAttackerGrounded`、受け手側は `grounded`（うちおとす/じゅうりょく/くろいてっきゅう）∨ `resolveAttackerGrounded({types: effectiveDefenderTypes, ability, item, isGravity})` で判定
- だいちのはどう以外の一般フィールド補正も接地を見るようになった（V3.19.1 の既知制限を解消）

#### 常時効果の精度向上（V3.19.2 の未対応3件）
- **ちからずく × いのちのたま**: プリセット `lifeOrb` に `suppressedBySheerForce: true`、`PassiveExpansionContext.isSheerForceAttack?(eventId)` を追加（ゴツゴツメットの `requiresContact` / `isContactAttack` と同じ枠）。`src/presentation/hooks/isSheerForceAttack.ts` の `makeIsSheerForceAttack(events, attackerAbility, defenderAbility)` が「その行動側の特性がちからずく ∧ 技に `hasSecondaryEffect`」を判定し、与ダメ（attack）・被ダメ（incoming）の両方で反動行をスキップ。`useBattleSequence` とゴースト行/固定化の ctx 両方に配線
- **たいねつ × やけど**: `deriveForSide` で status=やけど ∧ ability=たいねつ なら 1/32（floor）、ラベルに「（たいねつ）」。`presetKey` は `burn` のまま（手動行とのマージ重複排除を維持）
- **メガ前後の持ち物差**: 実装見送り（設計判断）。Champions のメガシンカはメガストーン所持が前提で持ち物由来の常時効果とは本来両立せず、メガ進化は通常1ターン目に起きるためライブ値（メガ後の特性）で導出する現行挙動が実戦上は正しい。引き続きライブ値を使用

#### 部分固定化時のターン末適用順の保持
- 固定化で生成する手動イベントに `pinnedTurn / pinnedOrder / pinnedTiming`（`PinnedEventMeta`）を付与し、`TurnEventLike` にも伝搬
- `PassiveEffectExpansion.assignTurnEndItems(turnEvents, items)`: 残りのターン末項目を `order` 順に走査し、「通常イベント、または `pinnedTiming==='turnEnd'` かつ `pinnedOrder <= order` の固定行」のうち最後のものの直後に割り当てる。`schedule.turnEndByEventId` と `turnEndItemsAfter(schedule, eventId, turn?)` を新設し、`useBattleSequence` / `afterEvent` / `pinPassiveEffects` がすべてこれを使う（`turnEndOwner` はレガシー扱い）
- 結果: 一部だけ固定化しても、残りゴースト行は固定行と TURN_END_ORDER どおりに交互配置され、段階的な部分固定化でも全件固定化と同じ列になる（等価性テストで保証）。残る注意点: 同一 `order` 同士は固定行が先、trailing 項目は末尾固定、固定行を手動で並べ替えた場合はその位置を尊重
- テスト: `PassiveEffectExpansion.test.ts`（+8）、`ImpliedPassiveEffects.test.ts`（+2）、`PassiveEffectPinning.test.ts`（+3）、`tests/presentation/isSheerForceAttack.test.ts`（新規4件）

### V3.19.5: 技「ぶちかまし」追加（2026-10-05）

- `moves.json` に ぶちかまし（Headlong Rush、じめん／物理／120／命中100／PP 5 → Champions 換算 8）を追加。`flags.contact` / `flags.punch`（てつのこぶし・パンチグローブ対象）、`selfStatDrops: def -1 / spd -1`（アーマーキャノンと同形）。`ja.json` に和名、`data-integrity.test.ts` にピン留め

### V3.19.4: もらいびの発動条件（2026-10-04）

- もらいびは `TYPE_IMMUNITY_ABILITIES`（防御側のほのお無効）だけが実装され、発動後の強化を指定できなかった。`PokemonPanel` の `ACTIVATABLE_ABILITIES` に `'もらいび': 'ほのお技を受けた後'` を追加し、`DamageCalculator` の攻撃実数値補正（`attackerAbilityActivated` ブロック、もうか等と同じ枠）で ほのお技 ×1.5
- 防御側パネルのトグルは被ダメイベント（防御側が撃つ側）で効く。防御側としてのほのお無効はトグルに関係なく常時
- 同リリースに含む（Unreleased から繰り入れ）: せいなるつるぎ・ＤＤラリアットの防御ランク無視、メガフラエッテ体重、セッション復元時の派生データ再解決
- テスト: `tests/domain/RegMCAbilities.test.ts` の「もらいび」4 件

### V3.19.3: 常時効果の「即時」挿入（2026-09-26）

- 常時効果は `start` / `turnEnd` / `perAttack` のターン境界に自動展開されるため、防御側の いのちのたま（防御側 `perAttack` ＝ `incoming` 直後）は被ダメイベントなしでは総合累積に乗らなかった。`PassiveTiming` を増やさず、「1 回分を時系列末尾へ手動イベントとして実体化する」方式で解決
- `src/presentation/components/results/passiveCatalogUtils.ts`: `passiveToManualEvent(kind, side, amount, label)` が `damage` → `attackerConst` / `defenderConst`、`recover` → `attackerRecover` / `defenderRecover`、`leechSeed` → `leechSeed{direction, amount}` の `source: 'manual'` イベントへ変換（カタログ行・ゴースト行で共用）
- `PassiveEffectRow` に `onInsertNow?`（「即時」ボタン、通常行と「自動（…）」行の両方）、`PassiveGhostRow` に `onInsertNow?`（その行の全項目を 1 回分ずつ末尾へ追加）。`PassiveCatalog.insertNow` は `resolveForSide` で現在の対象側の実量を解決し、ラベルは `${label}（即時）`。`amount.type === 'toxic'` の行はボタンなし
- 挿入後は通常の手動 const / recover 行なので、スナップショット保存・↑↓・削除が使える。`hasSequenceImpact` は既存どおり手動 const 行でも true になるため、攻守シミュレーション表が表示される（攻撃側 HP は不変）。テスト: `tests/presentation/passiveCatalog.test.tsx`（即時挿入 describe 5 件 ＋ ゴースト行 1 件）

### V3.19.2: 持ち物・状態異常からの常時効果の自動導出（2026-09-25）

- `src/domain/calculators/ImpliedPassiveEffects.ts`: `deriveImpliedPassiveEffects({ attacker, defender })` がパネル状態（`itemName` / `status` / `effectiveAbility` / `types`）からカタログ準拠の `PassiveEffect` を導出（id `implied:<side>:<presetKey>`、`origin: 'item' | 'status'`）。いのちのたま→`lifeOrb`、たべのこし→`leftovers`、くろいヘドロ→`blackSludge`（どくタイプ）/ `blackSludgeDamage`、やけど/どく/もうどく→`burn`/`poison`/`toxic`、ポイズンヒール＋どく系→`poisonHeal`、マジックガードはダメージ系のみ抑止
- `mergePassiveEffects(manual, implied)`: 同じ `(presetKey, side)` の手動効果があれば自動分を除外（二重計上防止）
- `src/presentation/hooks/useEffectivePassiveEffects.ts`: 手動＋自動の統合リストを両フック・ゴースト行・エクスポート・シミュレーション表示判定（`DamageSequenceSummary` は `useBattleSequence().showSequence`）で共有。自動効果はストア・スナップショットに保存しない
- 固定化: `origin` 付き効果は対象外（自動項目のみのゴースト行は「固定化」非表示、「すべて固定化」は手動のみ）。表示は「（持ち物）」「（状態異常）」付記、カタログは「自動（…）」バッジ
- 未対応: ちからずくの反動無効化・たいねつのやけど半減・メガシンカ前後の持ち物差（ライブ値使用）。テスト: `tests/domain/ImpliedPassiveEffects.test.ts` / `tests/presentation/impliedPassives.test.tsx`

### V3.19.1: だいちのはどうのフィールド対応 + M-C バランス調整（2026-09-18）

- **だいちのはどう**（`special: "terrain-pulse"`）: フィールドあり かつ 使用者が接地 → 威力 50→100、タイプが エレキ=でんき／グラス=くさ／サイコ=エスパー／ミスト=フェアリー に変化。解決後タイプに通常のフィールド補正 ×1.3 が乗る。フィールド内ではスキン特性（変換・×1.2）より優先
  - `MoveResolution.ts`: `resolveAttackerGrounded({ types, ability, item, isGravity })`（ひこう／ふゆう・うなぎのぼり／ふうせん は非接地。じゅうりょく・くろいてっきゅう は接地）、`resolveTerrainPulseType`、`isTerrainPulseActive`、`isLevitateLikeAbility`。`resolveWeatherAwareMoveType` / `resolveBasePower` に `terrain` / `attackerGrounded` を渡す
  - スキン ×1.2 は `move.type === 'ノーマル'` 判定のため、`DamageCalculator` は `terrainPulseActive` フラグでフィールド内の二重適用を抑止
  - エンジン・ユースケース（半減実判定）・`MoveSlots`・`DamageResultRow` が同じ判定を共有。テストは `tests/domain/TerrainPulse.test.ts`
- **Reg.M-C バランス調整**: でんこうそうげき `flags.punch: true`、スターアサルト 170、ねらいうち 85、きりさく 80、ねがいごと PP8。生成スクリプトに `CHAMPIONS_MOVE_POWER_OVERRIDES.slash` と `CHAMPIONS_MOVE_PP_OVERRIDES.wish` を追加
- **おはかまいり**: `powerOptions: [50, 100, 150, 200]`（さいきのいのりによる再瀕死を考慮。250 は UI が2段になるため見送り）

### V3.19.0: レギュレーション M-C 対応（2026-09-10）

#### データ追加
- **メガ 4 件**（`pokemon-mega.json`）: `mega-absol-z`（あく/ゴースト、きれあじ、65/154/60/75/60/151、49kg）、`mega-garchomp-z`（ドラゴン、ふゆう、108/130/85/141/85/151、99kg）、`mega-lucario-z`（かくとう/はがね、はどうのぼうご、70/100/70/164/70/151、49.4kg）、`mega-baxcalibur`（ドラゴン/こおり、ねつこうかん、115/175/117/105/101/87、315kg）
  - Z 形態は既存メガと `basePokemonId` を共有し、`PokemonRepository.getMegasByBaseId` 経由で X/Y と同じ複数形態 UI に載る
  - `MegaToggle.megaFormLabel(mega)`: 複数形態ボタンのラベルは日本語メガ名から「メガ」と種族名を除いた残り（X/Y/Z）で生成し、残りが空なら「メガ」。旧実装は key 末尾を大文字化していたため Z 形態種で「メガLUCARIO」になっていた（`tests/presentation/megaFormLabel.test.ts`）
- **ポケモン 8 件**（`pokemon.json`）: アローラペルシアン(10053)、カモネギ(83)、バリヤード(122)、フォクスライ(828)、オトスパス(853)、ネギガナイト(865)、ストリンダー(ローなすがた)(10849)、イキリンコ(イエロー/ホワイト)(10931)。既存 849/931 は「(ハイなすがた)」「(グリーン/ブルー)」へ改名
- **持ち物 7 件**（`items.json`）: ながねぎ / しめつけバンド / グランドコート / エレキ・グラス・ミスト・サイコシード。シードのランク +1 は手動ランク入力で扱う（自動適用なし）
- **技 14 件**（`moves.json`）: Showdown learnsets（Gen 8/9）と突合して欠落していたダメージ技。PP は Champions 4 段階へ換算
- 特性名の和訳統一: 英語表記 66 件を公式和名に変更し、和名と重複していた英語エントリを削除。`data-integrity.test.ts` に「ASCII 名が残らない」「ポケモン名/id が一意」のガードを追加

#### 計算エンジン（`DamageCalculator.ts`）
- `isProteanLike(ability)`（へんげんじざい／リベロ）を export し、ユースケース・UI の文字列比較を置換
- `isMoldBreaker(ability)` を export し、かたやぶり系の判定 4 か所（ふゆう・タイプ/フラグ無効化・防御補正特性・被ダメ軽減特性）と `CalculateDamageUseCase` の重複定義を統一
- `TYPE_IMMUNITY_ABILITIES`（特性→無効タイプ）と `isFlagImmuneAbility`（ぼうおん=音技／ぼうだん=弾技）で無効化を一括処理。ふゆう/ふうせんと同じ `typeEffCheck = 0` 経路（かたやぶり系で貫通）
- 防御実数値補正: ファーコート ×2、くさのけがわ（グラス中）×1.5 — `resolveDef` 内、`effectiveDefStat === 'def'` で判定（サイコショック等も正しく対象）。かたやぶり系で貫通
- 攻撃実数値補正: はりこみ ×2（`attackerAbilityActivated` 時。`ACTIVATABLE_ABILITIES` に「交代直後の相手」）
- がんじょうあご: `flags.bite` 技 ×1.5（きれあじ・メガランチャーと同じ最終補正枠）
- 最終ダメージ補正: はどうのぼうご（接触 ×0.5）、パンクロック防御側（音技 ×0.5）、かんそうはだ（ほのお ×1.25）、パンクロック攻撃側（音技 ×1.3）、はがねのせいしん（はがね ×1.5）— かたいツメ等と同じ `pokeRound` 逐次適用
- `CritRank.calcCritChance` に `attackerPokemonName` を追加。ながねぎ × カモネギ/ネギガナイト で急所ランク +2
- `PASSIVE_PRESETS` に `rockyHelmet`（damage/ratio 1/6 floor, perAttack, `requiresContact: true`）を追加。対象トグルを攻撃側にすると攻撃側最大 HP 基準で課金される。`PassiveExpansionContext.isContactAttack?(eventId)`（`src/presentation/hooks/isContactAttack.ts` の `makeIsContactAttack(events)` で生成）が attack / incoming の技の `flags.contact` を見て非接触技では課金しない。コールバック未指定・技不明なら従来どおり適用
- テスト: `tests/domain/RegMCAbilities.test.ts`（45 件）、`tests/domain/CritRank.test.ts`（7 件）、`data-integrity.test.ts` に `Reg.M-C data` describe（ピン留め）

#### きょけんとつげき使用後の状態（リリース前調整）
- 仕様（Gen 9 / Showdown `glaiverush`）: 使用者が次に技を使うまで、受ける攻撃の**最終ダメージ ×2**（乱数・急所等すべての補正の後）＋ 使用者への攻撃は必中
- エンジン: `DamageCalcInput.defenderGlaiveRushVulnerable` → `applyOtherModifiers` の最後で `pokeRound(d * 2)`。`CalculateDamageUseCase` の `PokemonBattleState.glaiveRushVulnerable` 経由で伝搬（`chargeActive` と同じ経路）
- ストア: `pokemonStore.glaiveRushVulnerable` / `setGlaiveRushVulnerable`（`COMMON_RESET_FIELDS` でリセット）。スナップショット・`swapStores`・`buildLibraryStore`（戦闘中フラグとして正規化時にリセット）に追加
- `PokemonPanel` の きあいだめ／じゅうでん トグル表示条件（リリース後調整）: きあいだめ は `store.moves` に「きあいだめ」があるとき、じゅうでん は「じゅうでん」があるか `effectiveAbility` が `CHARGE_GRANTING_ABILITIES`（でんきにかえる・ふうりょくでんき）のときのみ表示。条件を失うと `useEffect` で `focusEnergyActive` / `chargeActive` を false に戻す（隠れた補正の残留防止）
- UI: `PokemonPanel` で `pokemonId === 998`（セグレイブ、メガ含む）のとき攻守両パネルにトグル。防御側 ON → 結果行 ×2 かつ `hitRate = 1`（「XX%命中」表示が消える）。攻撃側 ON → ダメージ進行の被ダメイベントの初期状態
- 自動化: `src/domain/calculators/GlaiveRushState.ts` の純関数 `resolveGlaiveRushDoubling(events, initialAttackerVulnerable)` がイベント id → 2 倍要否の Map を返し、`useBattleSequence` / `useAccumulatedDamage` / `DamageProgressionPanel`（バッジ）が共有
  - `attack`: 適用時に `defenderVulnerable` なら与ダメ ×2（usages 全回）。適用後 `attackerVulnerable = (moveName === 'きょけんとつげき')`
  - `incoming`: 適用時に `attackerVulnerable` なら被ダメ ×2（攻守入替計算に `glaiveRushVulnerable: true` を渡す）。適用後 `defenderVulnerable = (moveName === 'きょけんとつげき')`
  - `setupTurn`: その側の状態を終了。定数ダメ・回復・痛み分け・メガシンカ・きのみ・宿り木は状態を継続（痛み分けは使用側が不明のため継続扱い＝既知の制限）
  - 初期状態: 攻撃側トグル → `attackerVulnerable`、防御側トグル → `defenderVulnerable`（その側が最初に動くまで）
  - 戻り値は `GlaiveRushScale { factor: 2|1|0.5, doubled }`。`AttackPayload.defenderGlaiveRush`（加算時に防御側トグル ON ＝ ロールに ×2 織り込み済み）は「状態有効なら factor 1・doubled true」「状態終了後なら factor 0.5（保存値は必ず偶数なので厳密に等倍へ戻る）・doubled false」。表示レンジと `AccumExportButton` は factor、バッジ・ラベルは doubled を使う
  - `expandAttackEvent(doubleDamage)` がロール系配列（rolls / rawRolls / critRolls / rawCritRolls / おやこあい親子 / 変動連続技）を一律 2 倍。ばけのかわの固定 1/8 は技ダメージではないため対象外
- テスト: `tests/domain/GlaiveRush.test.ts`（12 件）、`tests/presentation/glaiveRush.test.tsx`（8 件、両フックの `combinedProb` 一致を含む）

#### データ修正（Showdown 全件クロスチェックで発見）
- メガグソクムシャ: ききかいひ → かたいツメ、108 → 148kg。メガガブリアス 130 → 95kg。Z-A 由来メガ 18 件の体重を公式値へ
- メガフラエッテ（えいえんのはな）: 0.9 → 100.8kg（2026-09-26。Showdown `floettemega` と全 88 件のメガを突合し、ズレはこの 1 件のみ。`data-integrity.test.ts` にピン留め）
- **セッション復元時の派生データ再解決（2026-09-27）**: `useSessionStore` は各タブの `PokemonSnapshot`（baseStats / types / weight / メガ関連を含む）を localStorage に永続化するため、データ修正後も保存済みタブが古い値を持ち越していた（メガフラエッテ 0.9kg → ヘビーボンバー威力120）。`src/presentation/store/resolveDerivedFields.ts` に `resolveDerivedFields(s, { keepFormBaseStats? })`（`buildLibraryStore` から移設）と `refreshDerivedFields(s)` を置き、`restoreState`（攻守ライブ＋タブ復元）と `pokemonTabsStore.switchTab / closeTab` で適用。非メガでは `effectiveAbility` を上書きせず、ブレード／マイティ中は baseStats を維持。テスト: `sessionSnapshot.test.ts`「派生データの再解決」5 件、`pokemonTabsStore.test.ts` 1 件
- **防御ランク無視技（2026-10-04）**: `MoveData` / `MoveRecord` に `ignoreDefenseStages?: boolean` を追加し、せいなるつるぎ・ＤＤラリアットに付与。`CalculateDamageUseCase` で攻撃側てんねんと同じ経路（防御側 `def` / `spd` ランクを 0 として実数値を再計算）に乗せる。急所・くだけるよろい／じきゅうりょくの多段中ランク変動も無効。`DamageResultRow` に「防御ランク無視」バッジ。テスト: `tests/application/IgnoreDefenseStages.test.ts`
- オノノクス／クリムガン: ドラゴン/フェアリー → ドラゴン単（ヌメルゴンと同型の誤り）
- 重複ゴミエントリ削除: id 946（イッカネズミ/Tandemaus 混在）、965（キョジオーン/Clodsire 混在）、993（テツノブジン重複）
- 体重: コジョンド 35.5 / レシラム 330 / ゼクロム 345 / ホルード 42.4 / ラランテス 18.5
- 未対応（意図的）: ザシアン/ザマゼンタは剣・盾の王フォルム値のまま。ねつこうかん／こぼれダネ／ばんけん／ヘドロえき／グラスメイカーは計算式に直接効果がないため名前のみ。こおりのりんぷん・トランジスタ・りゅうのあぎと・いわはこび・こだいかっせい／クォークチャージ・わざわい系は和名化のみで計算未実装（別タスク。がんじょうあごはリリース前調整で実装済み）

### V3.18.0: 「ダメージ進行」ツールバー再設計（常時効果カタログ＋タブ化）

#### 概要
- ポケソル（pokesol.app/calc）の Champions 版を参考に、「ダメージ進行」パネル下部の
  AddEventToolbar（13 ボタン）＋ 背景効果セクション（防御側専用・折りたたみ）を
  **3 タブ（イベント / 定数ダメ / 回復）** に再編
- ポケソルから取り入れた長所: 発生源名付きカタログ行・丸め方式の明示・回数ステッパーによる複合積み上げ・サブタブ（割合/猛毒/固定）
- 当ツールの強み（順序を持つ時系列・攻守 2D 同時分布）は維持し、カタログ行を**ターン境界へ自動展開する「常時効果方式」**で両立

#### 常時効果モデル（`src/domain/models/PassiveEffect.ts`）
- `PassiveEffect { id, side, kind: damage|recover|leechSeed, amount, timing, count: number|'all', startTurn, order, presetKey?, label }`
  - `amount`: `ratio{num,den,rounding}` / `fixed{value}` / `stealthRock`（対象側のいわ相性）/ `toxic`（k/16 累進、上限 15）
  - `rounding`: floor / round / roundHalfDown（五捨五超入）/ ceil。割合は最低 1
- **ターン定義**: `attack`（usages 分）と `setupTurn` がターンを開始。他イベントは進行中ターンに属す。先頭のターン開始前は「ターン 0（開始時）」
- **タイミング**: `start`（先頭で count 回）/ `turnEnd`（startTurn 以降の各ターン末に 1 回。count がターン数を超える分は末尾に追加ターン、上限 20。'all' は全ターン）/ `perAttack`（その側の攻撃直後: 攻撃側= attack 各 usage、防御側= incoming）
- **同一ターン末の適用順** `TURN_END_ORDER`: 天候 → グラス回復 → 持ち物回復 → アクアリング → やどりぎ → どく → やけど → のろい → バインド → しおづけ → カスタム
- `PASSIVE_PRESETS`: カタログ（定数ダメ: ステルスロック・まきびし×1〜3・すなあらし・やけど・しおづけ・いのちのたま(攻撃毎)・どく・やどりぎ・バインド・のろい・もうどく / 回復: たべのこし・グラスフィールド・ポイズンヒール・アクアリング / 単発: じこさいせい系・こうごうせい系・さいせいりょく）
- `computeTurnRanges(events)` / `countTurns(events)`: UI の T 番号チップと展開ロジックが共有するターン境界の純関数

#### 展開ロジック（`src/domain/calculators/PassiveEffectExpansion.ts`、エンジン変更なし）
- `buildPassiveSchedule(events, effects, ctx)` → `PassiveSchedule { start, afterEvent[eventId], trailing, turnEnd, perAttackByTurn, perAttackByEventId, totalTurns }`
- `autoItemToSeqEvent(item)`: damage→attackerConst/defenderConst、recover→attackerRecover/defenderRecover、leechSeed→`leechSeed{direction,amount}`
- `useBattleSequence` が start → 各 usage 直後の攻撃側 perAttack → incoming 直後の防御側 perAttack → 各ターン末 → trailing の順に SeqEvent へ差し込む。`resolved` には `auto: true, turn` 付きで自動行を含める
- 防御側のみの常時効果でも `result` を計算（`showSequence` は false のまま）。`useAccumulatedDamage` は常時効果があれば統合パスを使う
- UI のゴースト行は `buildPassiveSchedule` を直接呼ぶ（2D DP を再実行しない）

#### ストア / スナップショット
- `progressionStore.passiveEffects` ＋ `addPassiveEffect / updatePassiveEffect / removePassiveEffect / clearPassiveEffects(tab?)`
- `hasSequenceImpact(s)`: 攻撃側 side の常時効果、または `leechSeed` 常時効果があれば true
- 旧 `constDmg / constRec / poisonTurns` はライブ状態から撤去。`ProgressionSnapshot` の optional フィールドとしてのみ残し、復元時に移行
  （constDmg → 固定 damage start count1 / constRec → 固定 recover turnEnd 'all' / poisonTurns → toxic count=N / 旧 `leechSeed` イベント → やどりぎ常時効果 count1）
- `leechSeed` イベント種別は復元互換のため型に残す（追加 UI は撤去）
- **きのみ設定の攻守対応**: 旧 `constRecBerry / constRecBerryThresholdPct / berryCudChew / berryHarvestChance` を `BerryConfig { amount, thresholdPct, cudChew, harvestChance }` に統合し、`defenderBerry` / `attackerBerry` の 2 フィールド＋`setBerry(side, patch)` に置換（旧フィールドはスナップショットの optional 入力としてのみ残し、復元時に `defenderBerry` へ移行）。`rearmBerry` イベントは `side` を持つ（旧データは defender 扱い）。`hasSequenceImpact` は `attackerBerry.amount > 0` でも true

#### UI
- `ProgressionTabs.tsx`: 時系列直下の 3 タブ（`role="tablist"`、矢印/Home/End）
- `EventInsertMenu.tsx` ＋ `eventInsertActions.ts`: 挿入可能イベントの単一定義（ターン進行 7 種 ＋ 手動 HP 補正 4 種）。`EventInsertGrid`（タブ内）と `EventInsertPopover`（行内「＋」）の 2 描画。タブ＝末尾追加、ポップオーバー＝直後挿入
- `EventRow.tsx`: 行内の挿入ボタン群を「＋」1 つに集約。attack / setupTurn 行に `T{n}` / `T{a}–{b}` チップ
- `PassiveDamageTab.tsx` / `PassiveRecoverTab.tsx`（共通内部 `PassiveCatalog`）: サブタブ・対象トグル [防御側|攻撃側]・クリア・カタログ行（ラベル / 発生源 / タイミングバッジ / 1 回あたり実量プレビュー / `[−] N [+]` / 「全」チップ / 開始ターン）・カスタム割合/固定の追加フォーム・単発サブタブ（時系列末尾へ回復イベント追加）・きのみサブタブ（旧背景効果から移設、防御側専用）
- `DamageProgressionPanel.tsx`: 開始 HP を見出し右に常時表示。常時効果の自動展開分を読み取り専用ゴースト行（「開始時: …」「T1末: すなあらし 防−11 · たべのこし 防+11」「自動」バッジ）で表示
- 撤去: `AddEventToolbar.tsx`、`BackgroundEffectsSection.tsx`、「イベントへ移動」、「＋宿り木」ボタン

#### エンジン: 攻撃側きのみ（`BattleSequenceCalc.ts`）
- `RunSequenceOptions.attackerBerry?: BerryOption`（`defenderBerry` と同形）
- 状態 packing を `key = ((aHP × stride + dHP) × dUnit + dState) × aUnit + aState` に拡張（各 unit は きのみなし 1 / はんすうなし 2 / はんすうあり 6）。両 unit=1 で従来キーに退化するため、防御側のみ／きのみなしの数値は完全に不変
- 攻撃側の発動契機は「攻撃側 HP が減少したイベント」（被ダメ・反動・attackerConst・宿り木(防→攻)・痛み分け・開始時）のみ。瀕死は判定より前に faintProb へ吸収
- ターン境界の はんすう cud カウントダウン／しゅうかく再装填は両側独立（確率は積）。`rearmBerry{side}` はその側だけ再装填
- `src/presentation/hooks/berryOption.ts`: `BerryConfig` → `BerryOption`（threshold = floor(maxHp × pct / 100)）変換を両フックで共有

#### ゴースト行の固定化（V3.18.1、`src/domain/calculators/PassiveEffectPinning.ts`）
- `pinPassiveEffects(events, effects, effectIdsToPin, ctx, genId)` → `PinResult { events, removedEffectIds }`。`buildPassiveSchedule` を全効果で構築し、対象 id の項目だけをフックと同一順序で `source: 'pinned'` の手動イベント（const / recover / `leechSeed{direction, amount}`）へ実体化し、対象の常時効果を取り除く
- 配置: start → 先頭 / 攻撃側 perAttack → 各 usage 直後 / ターン末 → `turnEndOwner` のイベント直後 / 防御側 perAttack → `incoming` 直後 / trailing → 末尾
- **usages 分割**: `attack` の最後の usage より前に固定化対象がある場合だけ usages=1 の N 行へ分割。コピー 1 は元 id・全フィールド維持、コピー 2 以降は新 id ＋ `firstHitNullified: false`・`firstHitFixedDamage` 削除（`expandAttackEvent` の 1 発目限定挙動と一致）
- ストア: `pinPassiveEffects(effectIds, ctx)` / `pinAllPassiveEffects(ctx)`（挿入イベント id 配列を返す）。UI: `PassiveGhostRow` の「固定化」（その行に現れる効果を全ターン分固定化）と見出しの「すべて固定化」。固定化行は `EventRow` に「固定」バッジ
- 等価性: `tests/presentation/passivePinningEquivalence.test.ts` で固定化前後の `combinedProb` / 急所込み / 分布 / `attackerFaintProb` の完全一致を検証
- 付随修正: `hasSequenceImpact` に `leechSeed` イベントを追加。`leechSeed` イベントに `amount? / label? / source?` を追加しフックが `amount` を優先
- 既知の制限: 部分固定化では残った常時効果のターン末項目が固定化済み行の後ろに回る（同一ターン末の order 前後が入れ替わりうる。数値はきのみしきい値に絡まない限り不変）

---

### V3.17.x: 個体登録・防御側タブ・総合累積のシーケンス統合（2026-08-07〜08-17）

#### V3.17.0 個体登録（`buildLibraryStore.ts` / `BuildLibraryModal.tsx`）
- 種族・メガ・SP・性格・特性・持ち物・技を名前付きで最大300件保存（localStorage `pcma-builds-v1`）。各パネルの「登録」「個体」ボタン、ポケモン検索の空クエリで最新8件を候補表示
- 読込は攻守とも現在パネルを上書き（新規タブ展開案は取りやめ）。クリップボード文字列でエクスポート/インポート（個別・全件、28フィールドのホワイトリストで再構築）
- 同時収録: 吸収回復の結果行併記（`DrainCalc.ts`）、持ち物19件追加（でんきだま・くろいてっきゅう・こうかくレンズ・おおきなねっこ等を計算反映）、フェイタルクロー

#### V3.17.1 防御側タブ（`pokemonTabsStore.ts` / `PokemonTabsBar.tsx`）
- `attackerTabsStore` を `createPokemonTabsStore` ファクトリに一般化し、防御側にも最大8タブ（攻守独立）。タブバーはヘッダー内から独立行へ
- `SessionSnapshot.defenderTabs?` を追加、旧データは防御側単一タブへ自動移行

#### V3.17.2 総合累積と攻守シミュレーションの一本化
- 痛み分けを「累積時HP」手入力で計算していた V3.5.0 の名残が原因で、累積と攻守シミュレーションが矛盾（撃破84%と「倒せない」が並存）。`hasSequenceImpact` が真なら総合累積も 2D エンジン結果から防御側分布・撃破率を導出するよう統合。攻撃展開を `expandAttackEvent.ts` に共通化、「累積時HP」入力欄を撤去
- stale な `vite.config.js` / `vitest.config.js` / `tailwind.config.js`（コミット済みの tsc 出力）が `vite.config.ts` より優先され `@/utils` が本番ビルドで解決できなかった問題を修正（削除＋ `.gitignore`）
- サマリーヘッダーが生の `MoveResult.min/max` を使い個別行（ばけのかわ・おやこあい等の補正後）と乖離していた問題を `computeMoveDisplaySummary.ts` の共有で解消

### V3.11.6: 与ダメ吸収技の回復が攻守シミュレーションに反映されないバグを修正

#### 不具合
- 与ダメイベント（加算エントリ）の吸収率を **表示用ラベル文字列**（例:「フラエッテ(えいえんのはな) の ドレインキッス」）から `MoveRepository.findByName` で検索していたため、ポケモン名込みのラベルでは技がヒットせず `drain` が常に undefined になっていた
- ドレインキッス等で削っても攻撃側HPが回復しない（被ダメ側の `incoming` イベントは技名直指定のため正常だった）

#### 修正
- `progressionStore.ts`: `AttackPayload` に `moveName?: string` を追加（label は表示用、moveName は技データ参照用と分離）
- `DamageResultRow.tsx`: `+加算` 時に `moveName` を保存
- `useBattleSequence.ts`: 吸収率を `ev.moveName` から取得するよう修正（ラベルパースを廃止）
- スナップショットは `cloneProgressionEvent` の `...ev` スプレッドで自動継承

---

### V3.11.1: 回復イベントに再生技用の天候プリセット（1/2・1/3・2/3）を追加

#### 背景
- 「定数回復」フィールドは たべのこし用に**毎ターン自動適用**されるため、つきのひかり等の「使ったターンだけ回復する再生技」には不向き（毎ターン乗ってしまう）
- 再生技は手動の「＋防御側回復／＋攻撃側回復」イベントを使うのが正解だが、回復量を手計算する必要があった

#### 変更（`DamageProgressionPanel.tsx`）
- 回復イベント（`defenderRecover` / `attackerRecover`）の EventRow に **`1/3` `1/2` `2/3` プリセットボタン** を追加
  - クリックで対象側の最大HP（防御側回復→防御側HP、攻撃側回復→攻撃側HP）から該当割合を一発入力
  - つきのひかり等の天候別回復（通常1/2・雨砂雪1/3・晴2/3）に対応
- `EventRow` に `defenderMaxHp` プロップを追加して伝搬
- 「定数回復」フィールドの毎ターン自動挙動は たべのこし用としてそのまま維持（住み分け）

---

### V3.11.0: 宿り木のタネ（攻↔防方向の1ティック）をイベントとして追加

#### 概要
- 「やどりぎのタネ」の挙動を、イベント時系列に挿入できる **1ティック単位** で実装
- ボタン2種類：「＋宿り木（攻→防）」「＋宿り木（防→攻）」
- 1ティック = 被ダメ側の最大HPの 1/8 をダメージ、同量を植え主が回復（実ダメは残HPでクランプ、回復は最大HPでクランプ）

#### エンジン（`BattleSequenceCalc.ts`）
- 新 `SeqEvent` kind `'leechSeed'`：`direction: 'fromAttacker' | 'fromDefender'`、`amount: number`（被ダメ側のHP/8、ホックが算出）
- 処理：被ダメ側残HP/0 でクランプ、撃破/瀕死は koProb/faintProb 吸収。きのみトリガーチェックは植え主側に発火（HP減少時のみ）

#### データモデル
- `ProgressionEvent` に `{ kind: 'leechSeed'; direction }` を追加
- スナップショット対応は既存 `cloneProgressionEvent` の `...ev` スプレッドで自動継承

#### ホック
- `useBattleSequence`: ティックを `floor(targetMaxHp/8)` で算出して `leechSeed` をそのまま渡す
- `useAccumulatedDamage`: 累積（防御側のみ）モードのため簡略変換
  - fromAttacker → `defenderConst(floor(defenderMaxHp/8))`
  - fromDefender → `defenderRecover(floor(attackerRealMaxHp/8))`（攻撃側ストアから算出）

#### UI（`DamageProgressionPanel.tsx`）
- イベント追加ボタン群の末尾に「＋宿り木（攻→防）」「＋宿り木（防→攻）」を追加
- EventRow に 🌱 アイコン付き表示（方向と効果の説明テキスト）

#### テスト
- `BattleSequenceCalc.test.ts` に4件追加（攻→防 1ティック・8ティックで撃破・防→攻・残HPクランプ）。計160件全パス

---

### V3.10.0: きのみ回復の例外特性・技対応（はんすう/しゅうかく/リサイクル/くいしんぼう/ほおぶくろ）

#### 概要
Gen 9 のきのみ回復にまつわる例外を `BattleSequenceCalc` のきのみ状態機械に実装。Bulbapedia でクロスチェック済み。

| 例外 | 仕様 | 実装 |
|---|---|---|
| **くいしんぼう** | 25%発動のきのみを50%発動に早める | しきい値%フィールド＋プリセット |
| **ほおぶくろ** | きのみ消費時に追加で最大HPの1/3回復 | 回復量に加算するプリセット |
| **はんすう** | 発動後、次のターン終了時にもう一度発動（計2回） | エンジン: `cudChew` cudカウントダウン状態 |
| **リサイクル**（技） | 消費したきのみを再装填 → 再発動 | 新イベント `rearmBerry` |
| **しゅうかく/ものひろい** | 各ターン終了時に確率（50%/晴れ・物拾100%）で再装填 | エンジン: `harvestChance` 確率分岐 |

#### エンジン拡張（`BattleSequenceCalc.ts`）
- `RunSequenceOptions.defenderBerry` に `cudChew?: boolean` / `harvestChance?: number` を追加
- 新 `SeqEvent` kind `'rearmBerry'`（消費済み→未消費に戻す）
- きのみ状態を `consumed(0/1)` ＋ `cud(0/1/2)` の packing に拡張
  - `berryUnit = きのみなし:1 / はんすうなし:2 / はんすうあり:6`、`key = (a*stride+d)*berryUnit + bstate`
- **ターン境界処理**（`attack` イベント後）: はんすう cud カウントダウン（2→1→再回復）、しゅうかく確率再装填
- はんすう発動時 cud=2 をセット → 次のターン末（attack 2回後）に +amount 再適用

#### データモデル（`progressionStore.ts`）
- `berryCudChew: boolean` / `berryHarvestChance: number`（0/0.5/1）追加
- `ProgressionEvent` に `{ kind: 'rearmBerry' }` 追加
- `sessionSnapshot.ts` に両フィールド追加

#### UI（`DamageProgressionPanel.tsx`）
- オボン/混乱実セクションに「+くいしんぼう（→HP≤50%）」「+ほおぶくろ（+1/3）」プリセット、「はんすう（2回）」チェック、「しゅうかく なし/50%/晴・物拾」トグルを追加
- イベント追加に「＋リサイクル」、EventRow に rearmBerry 表示を追加

#### データ修正
- `abilities.json` / `pokemon.json`: **はんすう** が英語名 `"Cud Chew"` のままだったのを和訳（リキキリン）

#### テスト
- `BattleSequenceCalc.test.ts` に4件追加（はんすう2回・リサイクル再装填・しゅうかく100%・しゅうかく50%確率分岐）。計156件全パス

---

### V3.9.0: 「オボン」フィールドを「オボン/混乱実」に拡張・しきい値を可変化

#### 概要
- v3.8.6 の「オボン」フィールドを「オボン/混乱実」に名称変更
- 発動しきい値（HP%）を可変フィールドとして追加。将来的に追加される混乱実（フィラのみ等）にも対応
  - オボンのみ: HP≤50% で +1/4 回復
  - 混乱実: HP≤25% で +1/3 回復

#### 変更
- `progressionStore.ts`: `constRecBerryThresholdPct: number`（HP%、デフォルト50）と `setConstRecBerryThresholdPct` を追加
- `sessionSnapshot.ts`: 新フィールドをスナップショットに追加
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`: `threshold = floor(defenderMaxHp × pct / 100)` で `defenderBerry` の閾値を算出
- `DamageProgressionPanel.tsx`:
  - フィールド名を「オボン/混乱実」に変更
  - 「HP≤[%]%で1回限り」のしきい値入力欄を追加（1〜100で編集可能）
  - プリセットボタンを `1/8 1/4 1/3` から **「オボン HP≤50% / +1/4」** と **「混乱実 HP≤25% / +1/3」** の2種類に変更（1/8 削除）
  - 各プリセットは回復量としきい値を同時に設定
- `AccumExportButton.tsx`: 出力に閾値%を含める

#### 動作確認
- 混乱実 HP=100, threshold=25, amount=33: 攻撃80 → 残20≤25 → +33 → ダメ47
- 混乱実 HP=100, threshold=25, amount=33: 攻撃50 → 残50(>25) → 未発動 → ダメ50
- 既存のオボンシナリオ（ブリジュラス流星群×2 vs ガブ、たべのこし＋オボン併用）はすべて維持

#### テスト
- `BattleSequenceCalc.test.ts` に混乱実シナリオ1件追加（計152件全パス）

---

### V3.8.6: 「定数回復」と「オボン回復」を別フィールドに分離

#### 背景
- v3.8.5 で「定数回復」をオボン専用（HP≤50%で1回限り）にしたため、たべのこし（毎ターン1/16）等の per-turn passive 回復が表現できなくなっていた
- 両セマンティクスを分離し、同時設定も可能に

#### 変更
- `progressionStore.ts`: `constRecBerry: number` フィールド・`setConstRecBerry` アクション追加。`constRec` は v3.8.4 セマンティクス（各与ダメ攻撃の直後に毎回適用）に復帰
  - **定数回復** (`constRec`): たべのこし/黒ヘド等の per-turn passive。各 attack の直後に `defenderRecover` イベントとして挿入
  - **オボン回復** (`constRecBerry`): HP≤50% で1回限り自動発動。`runBattleSequence` に `defenderBerry={threshold:floor(HP/2), amount:constRecBerry}` で渡す
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`: 両セマンティクスを併用適用
- `DamageProgressionPanel.tsx`: 「オボン」セクションを「定数回復」の下に追加（プリセット: 1/8, 1/4, 1/3）
- `AccumDurabilityPanel.tsx`: 耐久調整の静的回復量を `constRec * attackTurns + constRecBerry` で近似
- `AccumExportButton.tsx`: 両者を別々に出力
- `sessionSnapshot.ts`: `ProgressionSnapshot.constRecBerry` を追加

#### 動作確認
- たべのこしのみ: 攻撃50×3 + 12回復×3 = ダメ114（残78）
- たべのこし+オボン併用 (HP=192, オボン=48): T3 で HP=66 ≤96 → +48→114 → +12→126 = **ダメ66**

#### テスト
- `BattleSequenceCalc.test.ts` に併用シナリオ1件追加（計151件全パス）

---

### V3.8.5: 「定数回復」をオボン正確仕様（HP≤50%で1回限り発動）に変更

#### 不具合（v3.8.4）
- 「定数回復」を各与ダメ攻撃の直後に毎回適用するセマンティクスだったため、N回攻撃時に N×constRec の回復が乗り、最終HPが過大評価されていた
- 例: ブリジュラス流星群×2 (ガブHP=183, オボン=45)
  - 旧: Draco1後+45・Draco2後+45 = +90 → 最終HP 57〜90（実際の +45 のみ＝12〜45 と45差）

#### 修正
- `BattleSequenceCalc.ts`: `RunSequenceOptions` に `defenderBerry?: { threshold; amount }` を追加。状態に `berryConsumed` ビット (0/1) を加え、防御側HPが threshold 以下になった瞬間に1回限り `amount` 回復・以後消費して再発動しない
- 状態エンコーディング: `key = (aHP * stride + dHP) * 2 + berryConsumed`（オボン未指定時は従来通り 1x）
- 適用範囲: 攻撃・防御側定数ダメ・痛み分けの後にトリガー判定。被ダメ・攻撃側変化・回復イベントでは判定しない（HP上昇では発動しない原則）
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`: 攻撃直後の `defenderRecover` 挿入を撤回し、`runBattleSequence` に `defenderBerry = { threshold: floor(defenderMaxHp/2), amount: constRec }` を渡す方式へ変更
- `DamageProgressionPanel.tsx`: 定数回復のヒントを「オボン相当（HP50%以下で1回限り自動発動）」に更新

#### 動作確認（ブリジュラス流星群×2）
- 修正後: ko=0、ダメ **138〜171**（残HP 12〜45。オボン1回切りで正確）
- オボンなし対照: ko=1（確定撃破）

#### テスト（`BattleSequenceCalc.test.ts`）
- ブリジュラス流星群×2 vs ガブ(オボン)で `defenderBerry` 経由で min/max dmg = 138/171 を厳密検証
- HP50%超に留まる弱攻撃ではオボン未発動を検証
- 1回消費後、2発目以降は再発動しないことを検証

---

### V3.8.4: 「定数回復」を攻撃ごとの自動適用に変更（オボン等の位置依存対応・UI簡素化）

#### 変更
- V3.8.3 で追加した各攻撃行の「+回復」ボタンを廃止
- 背景効果の **「定数回復」を各与ダメ攻撃の直後に毎回適用**するセマンティクスに変更
  - これによりオボン等の位置依存条件回復が「定数回復」フィールド単独で再現可能に（ブリジュラス流星群×2 vs ガブリアス(オボン) で全乱数生存になることを確認）
  - 残飯（毎ターン1/16回復）にも同セマンティクスで対応可能
- 背景の `定数ダメ` + `もうどく` は従来どおり末尾で累計適用（砂/毒/火傷の合計）

#### 制約（UI で明示）
- 撃破判定は正確だが、回復量が「攻撃数 × 定数回復」分適用されるため、オボン（本来1回限り）使用時の **最終HPはやや過大評価** になる
- 精密な制御が必要な場合は、引き続き個別の `defenderRecover` イベントを明示挿入できる

#### 実装
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`: 各 `attack` イベント処理直後に `constRec` を `defenderRecover` イベントとして挿入。背景累計ダメ（`bgDamageTotal = constDmg + poisonTotal`）は末尾で適用。攻撃が0件のときは `constRec` も末尾に1回適用（取りこぼし防止）
- `useBattleSequence.ts`: ラベルが `seqEvents` と 1:1 で連動する `pushSeq` ヘルパーに統一
- `DamageProgressionPanel.tsx`: `+回復` ボタン・`addRecoverAfter` を削除、`onAddRecover` プロップを撤去、定数回復のヒントを更新

---

### V3.8.3: 攻撃の間に挟む条件回復（オボン等）用に攻撃行へ「+回復」を追加

#### 背景
- オボン（HP50%以下で1/4回復）は「1発目でHPが半分を切った後・2発目の前」に回復する＝**2発の間に挟まる回復**
- これを背景の「定数回復」（末尾でまとめて適用）で入れると、撃破が終端扱いで先に確定するため回復が効かず、本来は乱数生存のところが確定撃破になる
  - 例: ブリジュラス流星群→C-2流星群 vs ガブリアス(オボン)。2発合計の最小がHPちょうどでも、間にオボン1/4が入れば生存圏に入る

#### 修正（UX）
- `DamageProgressionPanel.tsx`: 各攻撃イベント行に **「+回復」ボタン** を追加。クリックでその直後に防御側回復イベントを挿入（初期値=`floor(defenderMaxHp/4)`＝オボン相当）
- 背景「定数回復」欄に「末尾適用。条件回復は各攻撃行の +回復 で挟む」旨のヒントを追記
- これにより「Draco1 → +回復(オボン) → Draco2」を1クリックで構成でき、回復が正しいタイミング（攻撃の間）で適用される

#### 補足（仕様）
- 背景定数回復は「末尾でまとめて適用」のまま（残飯のような終端回復向け）。位置依存の回復は攻撃行の「+回復」または「+防御側回復」イベントで明示的に挟む

---

### V3.8.2: 定数ダメ/回復が総合累積に反映されない不具合を修正

#### 不具合
1. **定数回復が消える**: 背景効果（定数ダメ/回復・もうどく合計）を**先頭イベント**として適用していたため、防御側が満タンの状態で回復が適用され、最大HPでクランプされて無効化されていた（例: 攻撃50＋回復20 が正味30ではなく50と表示）
2. **攻撃技未選択時に defenderMaxHp=0**: 結果/加算エントリが無いと防御側HPが0になり、定数の分数ボタン（+1/16 等）が0を加算 → 定数のみ入れたいケースで反映されなかった

#### 修正
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`: 背景効果の `totalConst` を**全攻撃・痛み分けの後（末尾）**に適用。攻撃で削れた後に回復が乗るためクランプされず正しく正味ダメージに反映（残飯は被弾後に回復するゲーム挙動とも一致）
- `DamageResultArea.tsx` / `DamageSummaryHeader.tsx` / `AccumExportButton.tsx`: defenderMaxHp のフォールバックに**防御側ストアの実HP**（`calculateHP(baseStats.hp, sp.hp)`）を追加。攻撃技未選択でも定数が正しい防御側HPで計算される

#### テスト
- `BattleSequenceCalc.test.ts` に1件追加（「定数回復は攻撃の後に適用すると正味ダメージを減らす（残飯）」: 攻撃50→回復20で正味30を検証）

---

### V3.8.1: シーケンスモードの痛み分けで両者HPを均すよう修正

#### 修正内容
- `useBattleSequence` が痛み分けイベント解決時に `attackerHp` を渡していたため、シーケンスモードでも「防御側のみ均す（累積モード）」挙動になり、攻撃側のHPが回復しないバグを修正
- 修正後: シーケンスモードでは `attackerHp` を渡さず、2Dエンジンが追跡中の同時分布から `floor((aHP + dHP) / 2)` で両者を均す（既存のテスト「攻撃側が被弾後に痛み分けすると回復量が減る」「攻撃側生存と防御側撃破の同時確率が正しく分離される」が想定する挙動）
- 累積モード（`useAccumulatedDamage`）は引き続き `attackerHp` を渡し、防御側のみを均す挙動を維持

#### 影響
- 「鬼火→地震耐え→痛み分けで回復→地震耐え→祟り目で撃破」のような典型シナリオで、痛み分け時に攻撃側が正しく回復するようになり、攻撃側生存率が現実的な値になる
- UI: 痛み分けイベントの「攻撃側HP」入力欄ラベルを「累積時の攻撃側HP」に変更し、シーケンスでは追跡中HPが使われる旨をツールチップで明示

#### テスト
- `BattleSequenceCalc.test.ts` に1件追加（「シーケンスモードの痛み分けは攻撃側も回復し、次の被ダメを耐えられる」: 痛み分けあり/なしの対照テストで生存率の差を検証）

---

### V3.8.0: データモデル統合（単一イベント時系列）

#### 概要
- 「累積エントリ」「シーケンスステップ」「痛み分け」を **単一の `events: ProgressionEvent[]`** に統合
- 旧 `accumStore` と `battleSequenceStore` を廃止し、`progressionStore` ひとつに集約
- UI も単一の `DamageProgressionPanel` に統一。痛み分け入口・被ダメ入口・定数入口がすべて1か所
- シーケンス出力（生存率・各ステップHP）は「攻撃側に影響するイベント（被ダメ・攻撃側定数・痛み分け）または開始HP指定」がある時のみ自動表示。`enabled` トグル廃止

#### `progressionStore.ts`（新規・統合）
```ts
type ProgressionEvent =
  | { kind: 'attack'; id; ...AttackPayload (旧 AccumEntry); usages }
  | { kind: 'painSplit'; id; attackerHp }
  | { kind: 'incoming'; id; moveName; crit }
  | { kind: 'defenderConst' | 'attackerConst' | 'defenderRecover' | 'attackerRecover'; id; amount }
```
- 背景効果（`constDmg/constRec/poisonTurns`）と開始HP は別フィールド維持
- アクション: `addAttack` / `setAttackUsages` / `addEventAfter` / `removeEvent` / `moveEvent` / `updateEvent` / 背景効果 setter / `clear`
- DistributiveOmit で discriminated union の id 除去型を維持

#### 削除されたファイル
- `src/presentation/store/accumStore.ts`
- `src/presentation/store/battleSequenceStore.ts`
- `src/presentation/components/results/DamageAccumPanel.tsx`
- `src/presentation/components/results/BattleSequencePanel.tsx`

#### 新規/書き換えファイル
- `DamageProgressionPanel.tsx`（新規）: 統合パネル。イベント時系列リスト＋背景効果＋シーケンス出力を一画面に
- `DamageProgressionSection.tsx`: 統合パネルのみを内包する形に簡素化
- `useAccumulatedDamage.ts`: `progressionStore.events` から ProgressionEvent を読み、SeqEvent に変換（累積モード=攻撃側HP固定）
- `useBattleSequence.ts`: 同じ events を読みつつ攻撃イベントの usages 展開・被ダメ攻守入替を継承。`enabled` 廃止＝`hasSequenceImpact()` で自動判定
- `sessionSnapshot.ts`: `AccumSnapshot` + `BattleSequenceSnapshot` を `ProgressionSnapshot` に統合

#### 移行影響
- 旧 AccumEntry はそのまま AttackPayload として AttackEvent 内に再利用（型互換性高い）
- 痛み分けの入口は「攻撃イベント右の +痛み分け」と「下部アクションバー +痛み分け」の2つから「単一のイベントリスト」へ。両者は同じ `addEventAfter` を呼ぶだけで、結果は1つのイベント列に集約される
- 被ダメ・攻撃側定数・攻撃側回復のあるイベント列を組んだ瞬間にシーケンス出力が自動表示される

---

## 重要なファイルと役割

| ファイル | 役割 |
|----------|------|
| `src/domain/calculators/CritRank.ts` | 急所ランク計算（技・特性・アイテム・きあいだめを統合して急所率を返す） |
| `src/domain/calculators/DamageCalculator.ts` | コアダメージ計算（タイプ相性・STAB・特性等） |
| `src/domain/calculators/RecoilCalc.ts` | 反動技の自傷反動ダメ計算（率解決＝いしあたま/マジックガード無効、`max(1, round(実ダメ×率))`、防御側最大HPクランプ）。結果行の反動併記とシミュレーションで共有（V3.16.2） |
| `src/domain/calculators/DrainCalc.ts` | 吸収技の回復量計算（`max(1, floor(実ダメ×率))`、防御側最大HPクランプ、分数ラベル、おおきなねっこ ×5324/4096）。結果行の吸収併記とシミュレーションで共有（V3.16.3 / V3.17.1） |
| `src/domain/calculators/ImpliedPassiveEffects.ts` | パネル状態（持ち物・状態異常・特性）から常時効果を自動導出しマージ。`deriveImpliedPassiveEffects` / `mergePassiveEffects`（V3.19.2） |
| `src/presentation/hooks/useEffectivePassiveEffects.ts` | 手動常時効果と自動導出効果を合成するフック。`useEffectivePassiveEffects` / `impliedPassivesFromStores`（V3.19.2） |
| `src/presentation/components/results/passiveCatalogUtils.ts` | 常時効果カタログ用の定数・ヘルパー。`TIMING_BADGE` / `resolveForSide` / `passiveToManualEvent`（「即時」挿入 V3.19.3） |
| `src/presentation/store/resolveDerivedFields.ts` | 種族値・タイプ・体重・メガ形態をリポジトリから再解決。`resolveDerivedFields` / `refreshDerivedFields`（保存タブ復元時 V3.19.4） |
| `src/domain/calculators/MovePowerResolution.ts` | 技の基本威力を解決する唯一の実装（体重依存・エレキボール・ジャイロボール・つけあがる等）。`resolveBasePower`（V3.18.2） |
| `src/presentation/components/moves/movePowerLabel.ts` | 技チップの威力ラベル文字列（「威力可変」等）を生成。`getPowerLabel` |
| `src/presentation/hooks/computeMoveDisplaySummary.ts` | 結果行用のダメージ範囲・KO表示サマリを純関数で算出（ばけのかわ・おやこあい・連続技補正込み）。結果行とサマリーヘッダーで共有 |
| `src/presentation/hooks/expandAttackEvent.ts` | 攻撃イベントを SeqEvent 列へ展開（usages・マルチスケイル・急所混合）。`expandAttackEvent` / `needsCritPass`。累積/シーケンス両フックで共有（V3.17.2） |
| `src/domain/calculators/GlaiveRushState.ts` | きょけんとつげき後の被ダメ倍率（×2）を時系列から解決。`resolveGlaiveRushDoubling` / `glaiveRushScaleOf`（V3.19.0） |
| `src/presentation/hooks/isContactAttack.ts` | 接触技判定コールバックを生成（ゴツゴツメット課金用）。`makeIsContactAttack` |
| `src/presentation/hooks/berryOption.ts` | `BerryConfig` を実HPしきい値の engine オプションに変換。`toBerryOption` |
| `src/domain/calculators/MoveResolution.ts` | 接地・天候・フィールドによる技タイプ/威力の解決。`resolveAttackerGrounded` / `resolveTerrainPulseType` / `resolveWeatherAwareMovePower`（V3.19.1） |
| `src/presentation/store/buildLibraryStore.ts` | 登録個体ライブラリ（上限300、localStorage `pcma-builds-v1`）。`useBuildLibraryStore` / `normalizeBuildSnapshot` / `loadRegisteredBuild`（V3.17.0） |
| `src/presentation/store/pokemonTabsStore.ts` | 攻守ポケモンタブ（上限10・横1列に収まる最大数）のストアファクトリ。`createPokemonTabsStore` / `useAttackerTabsStore` / `useDefenderTabsStore`（V3.17.1） |
| `src/presentation/components/pokemon/BuildLibraryModal.tsx` | 登録個体の登録・検索・エクスポート/インポート UI（V3.17.0） |
| `src/presentation/components/pokemon/PokemonTabsBar.tsx` | 片側ポケモンのタブバー UI（`side` prop で攻守共用）（V3.17.1） |
| `src/domain/models/Move.ts` | Move 型定義、`selfStatDrop` / `selfStatDrops` / `alwaysCrit` / `critChance` / `escalating` フィールドを含む |
| `src/data/schemas/types.ts` | JSON スキーマ型定義（MoveRecord に上記フィールドすべてあり） |
| `src/data/json/moves.json` | 技データ（日本語名・英語名・威力・命中・特殊フラグ・`critChance` 等） |
| `src/presentation/hooks/useDamageCalc.ts` | 計算実行、`result` と `critResult` を返す |
| `src/presentation/store/sessionStore.ts` | タブ管理（生成・切替・複製・リネーム・クローズ）。切替時に現タブ保存→対象タブ復元 |
| `src/presentation/store/sessionSnapshot.ts` | ライブストアのスナップショット取得・復元ヘルパー（深いコピーで参照共有を防止） |
| `src/presentation/components/session/SessionTabsBar.tsx` | タブバー UI（クリック切替・ダブルクリックでリネーム・×でクローズ・＋で新規） |
| `src/presentation/store/resultStore.ts` | `MoveResult` 型（`result`, `critResult` の両方を保持） |
| `src/domain/models/PassiveEffect.ts` | 常時効果の型・カタログ `PASSIVE_PRESETS`・丸め・`resolvePassiveAmount`・ターン境界 `computeTurnRanges`（V3.18.0） |
| `src/domain/calculators/PassiveEffectExpansion.ts` | 常時効果をターン境界へ展開する純関数 `buildPassiveSchedule` / `autoItemToSeqEvent`（V3.18.0） |
| `src/domain/calculators/PassiveEffectPinning.ts` | 常時効果の固定化（自動展開分を位置そのままの手動イベントへ変換、usages 分割、`pinnedTurn/Order/Timing` メタ付与で部分固定化後も順序保持）（V3.18.1 / V3.20.0） |
| `src/presentation/hooks/isSheerForceAttack.ts` | ちからずく × 追加効果技の判定コールバックを生成（いのちのたま反動のスキップ用）。`makeIsSheerForceAttack`（V3.20.0） |
| `src/presentation/components/results/BerryGhostRow.tsx` / `berryGhostText.ts` | きのみ発動の読み取り専用ゴースト行（発動確率・期待回復・はんすう/しゅうかく/リサイクル）と文言ヘルパー（V3.21.2） |
| `src/presentation/store/progressionStore.ts` | **統合イベント時系列ストア**。`events: ProgressionEvent[]`（attack/painSplit/incoming/const/recover を1配列に）＋ 常時効果 `passiveEffects` ＋ きのみ設定 `defenderBerry / attackerBerry` ＋ 開始HP |
| `src/presentation/hooks/useAccumulatedDamage.ts` | progression events を SeqEvent 列（攻撃側HP固定モード）に変換し2Dエンジン経由で累積分布/KO確率を導出 |
| `src/presentation/hooks/useBattleSequence.ts` | 同じ progression events を読み攻撃イベントの usages 展開・被ダメ攻守入替を継承。`hasSequenceImpact()` で出力可否を自動判定 |
| `src/presentation/components/results/DamageProgressionPanel.tsx` | **統合パネル**。開始HP・イベント時系列（T番号チップ・常時効果ゴースト行）・`ProgressionTabs` |
| `src/presentation/components/results/ProgressionTabs.tsx` | 「イベント / 定数ダメ / 回復」タブ列（V3.18.0） |
| `src/presentation/components/results/EventInsertMenu.tsx` / `eventInsertActions.ts` | 挿入可能イベントの単一定義とグリッド/ポップオーバー描画（V3.18.0） |
| `src/presentation/components/results/PassiveDamageTab.tsx` / `PassiveRecoverTab.tsx` | 常時効果カタログ UI（サブタブ・対象トグル・回数ステッパー・きのみ・単発）（V3.18.0） |
| `src/presentation/components/results/DamageProgressionSection.tsx` | 「ダメージ進行」見出し付きで統合パネルを内包 |
| `src/domain/calculators/KoProbabilityCalc.ts` | 累積KO確率DP、`applyPainSplitToDmgDist`、変動連続技分布 |
| `src/domain/calculators/BattleSequenceCalc.ts` | バトルシーケンス2D同時分布DP（攻守HP・被ダメ・痛み分け・定数・吸収の時系列変換） |
| `src/presentation/components/results/DamageResultArea.tsx` | 結果行 + FieldStateBar + DamageProgressionSection の配置 |
| `src/presentation/components/results/DamageResultRow.tsx` | 急所トグル・自己デバフボタン・加算ボタン（progressionStore.addAttack 呼び出し）・期待ダメ表示・反動/吸収の乱数幅併記行（V3.16.2/V3.16.3） |
| `src/presentation/components/results/DamageSummaryHeader.tsx` | 最上部サマリーパネル（累積バー＋ヒストグラム。progressionStore.events から defenderMaxHp 取得） |
| `src/presentation/components/results/DurabilityPanel.tsx` | 耐久調整パネル（個別技・H+B/D最適SP配分テーブル） |
| `src/presentation/components/results/AccumDurabilityPanel.tsx` | 耐久調整パネル（累積・HP投資のみ最適化、progressionStore から attack イベント抽出） |
| `src/application/usecases/FindOptimalAccumDurability.ts` | 累積用の耐久調整ロジック（HP のみ列挙、もうどく再計算込み） |
| `src/presentation/components/results/AccumHistogram.tsx` | 累積ダメージ分布ヒストグラム（整数 bin 化で離散分布対応） |
| `src/application/usecases/FindOptimalSpUseCase.ts` | 耐久調整ロジック（二分探索 + 全組み合わせ列挙） |
| `src/infrastructure/version.ts` | `__APP_VERSION__`（Vite が package.json から注入） |
| `src/domain/calculators/SpecialMoveCalc.ts` | 特殊技の威力解決（体重依存・エレキボール・ジャイロボール・ヘビーボンバー等） |
| `src/data/json/pokemon-mega.json` | メガポケモンデータ（`weight` フィールド含む全 91 件。Z形態は basePokemonId を共有） |
| `src/domain/calculators/ShellSideArm.ts` | シェルアームズの物理/特殊解決（`resolveShellSideArmCategory` / `resolveShellSideArm`）。ユースケース層 `prepareMoveForCalculation` から 1 回だけ呼ぶ（V4.0.0） |
| `src/domain/calculators/TypeLoss.ts` | 技によるタイプ消失（はねやすめ・もえつきる・でんこうそうげき）の実効タイプ解決。`applyTypeLoss` / `TYPE_LOSS_MOVES`（V4.1.0） |
| `src/domain/calculators/SubstituteBypass.ts` | みがわり貫通（すりぬけ・すじがねいり・音技）と壁無視（すりぬけ）の判定。結果行バッジとエンジンの壁補正で共有（V4.0.0） |
| `src/domain/calculators/{damage,sequence,passive}/` | V5.0.0 で分割したダメージ計算・2D シーケンス・常時効果展開の内部モジュール群 |
| `src/domain/constants/itemTypeBoost.ts` / `scripts/generate-item-boosts.mjs` | `items.json` を正本とするタイプ強化アイテム補正表と生成スクリプト（V5.0.0） |
| `src/presentation/components/results/AutoEffectGhostRow.tsx` / `QuickAddBar.tsx` / `RowActionMenu.tsx` | 統合ゴースト行・クイック追加バー・行アクションメニュー（V5.0.0） |
| `docs/v5.0.0-ux-ui-design.md` / `docs/v5.0.0-refactoring-plan.md` | V5.0.0 の UX/UI 設計書および全5層リファクタリング設計・監査記録 |
| `scripts/check-regulation-roster.mjs` | 新レギュレーションの名簿と Showdown データから未収録ポケモン/メガ/持ち物/技と習得技の収録漏れを洗い出す（V4.0.0） |
| `tests/domain/smogonCrossCheck.test.ts` | `@smogon/calc`（Gen 9）との 16 ロール突合（571 ケース＋件数確認1件）。補正の段階・連結・丸めの回帰防止 |
| `tests/domain/pkdxCrossCheck.test.ts` | pkdx v0.4.12 の damage engine との挙動一致テスト |

---

## 開発コマンド

```bash
npm run dev          # 開発サーバー起動
npm run build        # 本番ビルド（tsc -b && vite build）
npm run typecheck    # 型チェックのみ
npm run lint         # ESLint
npm run test         # Vitest（一回実行）
npm run test:watch   # Vitest（ウォッチモード）
```

---

## デプロイフロー

1. feature ブランチで開発 → main にマージ
2. GitHub Actions (`.github/workflows/deploy.yml`) が自動で型チェック・テスト・ビルド・GitHub Pages デプロイ
3. デプロイ完了まで数分かかる場合がある

---

## 注意事項

- **ブランチ**: 開発は `claude/debug-pokemon-damage-calc-Rd6jZ` または新規 feature ブランチで行い、完了後 main へマージ
- **バージョン管理**: `package.json` の `version` フィールドを更新すれば `APP_VERSION` に反映される
- **テスト**: ドメイン層のユニットテストが `tests/domain/` にある。新機能追加時は対応テストを追加すること
- **型**: TypeScript strict モード。`any` は使わない
- **スタイル**: TailwindCSS。ダークモード対応（`dark:` プレフィックス）
- **日本語**: ひらがな↔カタカナ変換は `src/utils/japanese.ts` を使用
