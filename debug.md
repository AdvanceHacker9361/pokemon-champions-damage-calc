# Debug Context

このファイルは、Pokemon Champions Damage Calculator のデバッグ時に得た文脈・判断・修正内容を蓄積するためのメモです。

## 記録ルール

- このファイルは UTF-8 で保存する。
- PowerShell で確認する場合は `Get-Content -Encoding UTF8 debug.md` を使う。
- 文字化けした出力を貼り付けず、読める日本語として追記する。

## 2026-06-16: M-A 持ち物候補の網羅と反映

### 依頼内容

- M-A で使える持ち物が全て反映されていない。
- 持ち物の英語併記は不要。
- 持ち物入力はタイピング入力中に候補表示する形にする。
- 修正後、本番デプロイまで実施。

### 調査結果

- `src/data/json/items.json` は当初 49 件のみだった。
- V3.11.7 相当の参照コミットは `512e385` だったが、その時点の `items.json` も現行と同じ 49 件で、単純な履歴復元では網羅性は増えなかった。
- ローカル tag は `v1.0.0` のみで、V3.11 系 tag は存在しなかった。
- 持ち物の計算反映は `calcTag` ではなく、日本語名の文字列判定に依存している。
  - 主な実装箇所: `src/domain/calculators/DamageCalculator.ts`
  - 急所系: `src/domain/calculators/CritRank.ts`
  - いかさまダイス: `src/domain/calculators/KoProbabilityCalc.ts`
- `ItemSelect` はもともとテキスト入力 + 候補表示の combobox 形式だったが、英語名も候補内に表示していた。

### 半減実の状態

半減実は実装済み。

- `HALF_BERRIES` に 18 タイプ分の半減実が定義されている。
- 通常の半減実は「対応タイプ + 効果抜群」のときダメージ 0.5 倍。
- `ホズのみ` はノーマル技に対して等倍でも発動する例外。
- 連続技・おやこあいの 2 発目以降は `skipHalfBerry` により消費済み扱い。
- テストは `tests/domain/DamageCalculator.test.ts` の「半減実の skipHalfBerry」で確認されている。

### 実施した修正

対象ファイル:

- `src/data/json/items.json`
- `src/domain/calculators/DamageCalculator.ts`
- `src/presentation/components/pokemon/ItemSelect.tsx`
- `tests/domain/DamageCalculator.test.ts`

変更内容:

- `items.json` を 49 件から 131 件へ拡張。
  - 火力/能力系: `ちからのハチマキ`, `ものしりメガネ`, `パンチグローブ`, `メトロノーム`, `じゃくてんほけん`, `きゅうこん`, `じゅうでんち`, `のどスプレー`, `ものまねハーブ`, `ブーストエナジー`
  - 防御/補助系: `しんかのきせき`, `ふうせん`, `ゴツゴツメット`, `ぼうじんゴーグル`, `クリアチャーム`, `おんみつマント`, `だっしゅつボタン`, `だっしゅつパック`, `レッドカード`
  - 回復/きのみ: `たべのこし`, `くろいヘドロ`, `オボンのみ`, 混乱実、状態異常回復実、能力上昇実
  - タイプ強化: 既存のタイプ強化アイテムに加え、おこう系、プレート全 17 種、ジュエル全 18 種
- `ItemSelect.tsx` の候補表示から英語名の 2 行目を削除。
- `ItemSelect.tsx` の候補表示数を 12 件から 20 件に増やした。
- `ItemSelect.tsx` の placeholder を `入力して持ち物検索...` に変更。
- `DamageCalculator.ts` に追加反映。
  - `ちからのハチマキ`: 物理技 1.1 倍
  - `ものしりメガネ`: 特殊技 1.1 倍
  - `パンチグローブ`: パンチ技 1.1 倍
  - `しんかのきせき`: 防御/特防 1.5 倍
  - `ふうせん`: 接地していない防御側へのじめん技を無効化
  - おこう/プレート: 対応タイプ 1.2 倍
  - ジュエル: 対応タイプ 1.3 倍
- `tests/domain/DamageCalculator.test.ts` に追加持ち物補正の回帰テストを追加。

### 検証

ローカルで実行済み:

- `npm run typecheck`
- `npm run test -- --run tests/domain/DamageCalculator.test.ts tests/data/data-integrity.test.ts`
- `npm run lint`
- `npm run test`
- `npm run build`

GitHub Actions:

- PR CI: success
- main CI: success
- Deploy to GitHub Pages: success

### デプロイ情報

- ブランチ: `codex/restore-ma-items`
- コミット: `f17bbed Restore held item coverage`
- PR: `https://github.com/AdvanceHacker9361/pokemon-champions-damage-calc/pull/64`
- Merge commit: `c6747b2`
- 本番 URL: `https://advancehacker9361.github.io/pokemon-champions-damage-calc/`

### 注意点・今後の論点

- `nameEn` は UI 表示からは削除したが、データ互換・既存テスト・英語検索のため `items.json` には残している。
- 持ち物効果は現在も日本語名の文字列判定に依存しているため、名称ゆれがバグになりやすい。
- `calcTag` はほぼ計算に使われていない。将来的には `calcTag` ベースの判定へ寄せると安全。
- `こだわりスカーフ`, `きあいのタスキ`, `ひかりのこな`, `メガストーン`, `ゴツゴツメット`, `たべのこし`, `オボンのみ` などは、ダメージ単発計算ではなく速度・命中・瀕死耐え・反動/接触・回復タイミングなどの別モデルが必要なため、選択肢にはあるが単発ダメージ式へ自動反映しないものがある。
- 回復系は既存のイベント時系列/背景効果 UI で手動表現する設計。
- GitHub Actions に Node.js 20 actions deprecated の warning が出ている。将来、workflow の action version または Node 24 対応確認が必要。

## 2026-06-17: Reg.M-B メガムクホーク特性修正

### 依頼内容

- メガムクホークの特性を `あまのじゃく` に修正する。
- 能力変化が逆転する特性なので、計算機上で関連する挙動も確認する。
- この修正ではバージョン更新は行わない。
- `debug.md` に文脈を保存し、本番までデプロイする。

### 実施した修正

- `src/data/json/pokemon-mega.json`
  - `メガムクホーク` の特性を `いかく` から `あまのじゃく` へ変更。
- `src/presentation/components/results/DamageResultRow.tsx`
  - 技使用後の自ステータス変化ボタンで、攻撃側特性が `あまのじゃく` の場合にランク変化を反転。
  - 単一変化の `selfStatDrop` と複数変化の `selfStatDrops` の両方に対応。
  - ボタンの矢印・符号・ツールチップも反転後の実適用値に合わせる。

### 判断メモ

- `あまのじゃく` は単発ダメージ式へ直接倍率を掛ける特性ではない。
- ただし、このアプリには `りゅうせいぐん` や `アーマーキャノン` などの使用後ランク変化ボタンがあるため、ここは実用上の影響範囲として修正対象にした。
- 相手から受ける能力変化の反転は、現状 UI では手動ランク操作で表現する設計のため、自動イベント化は今回の範囲外。

## 2026-06-17: 技データ修正（ふんどのこぶし / ゴールドラッシュ）

### 依頼内容

- `ふんどのこぶし` の仕様を修正する。
  - これまでに受けた攻撃1回につき威力が50上がる。
  - 最大威力は350。
  - 手持ちに戻るとリセット。
  - パンチ系の技で、`てつのこぶし` の時は威力が1.2倍になる。
- `ゴールドラッシュ` を追加・修正する。
  - タイプ: はがね
  - 分類: 特殊
  - 威力: 120
  - 命中率: 95
  - PP: 8
  - 対象: 相手全体
  - 攻撃後、自分の `とくこう` ランクが2段階下がる。
- この修正ではバージョン更新は行わない。

### 実施した修正

- `src/data/json/moves.json`
  - `ふんどのこぶし` に `powerOptions: [50, 100, 150, 200, 250, 300, 350]` を追加。
  - `ふんどのこぶし` は既に `flags.punch: true` だったため、`てつのこぶし` の既存 1.2倍処理がそのまま適用される。
  - `ゴールドラッシュ` を新規追加。
  - `ゴールドラッシュ` に `selfStatDrop: { stat: "spa", stages: -2 }` を設定し、使用後C-2ボタンを出すようにした。
- `src/data/i18n/ja.json`
  - `make it rain` → `ゴールドラッシュ` の和訳を追加。
- `src/presentation/components/moves/MoveSlots.tsx`
  - 可変威力ボタンを折り返し可能にし、`ふんどのこぶし` の7段階威力でもUIが詰まりにくいようにした。
- `tests/data/data-integrity.test.ts`
  - `ふんどのこぶし` の威力選択肢とパンチフラグを固定テスト化。
  - `ゴールドラッシュ` のタイプ・分類・威力・命中・PP・C-2を固定テスト化。

### 判断メモ

- `ふんどのこぶし` の被弾回数は現在の単発計算状態から自動追跡できないため、手動の可変威力ボタンとして扱う。
- 手持ちに戻った時のリセットも、同じ理由で自動状態管理せず、ユーザーが威力50へ戻す運用にする。
- `ゴールドラッシュ` の「相手全体」対象はシングルバトルの単体ダメージ計算では直接の倍率影響がないため、技データ上の威力・命中・使用後ランク変化を優先して反映した。

## 2026-06-17: Reg.M-B メガ特性誤適用の復旧

### 発覚内容

- 本番でメガムクホークの特性がまだ `いかく` のままだった。
- 調査したところ、以前の特性修正が同名特性の別メガ個体へ当たっていた。
  - メガライボルト: `あまのじゃく` になっていた。
  - メガバシャーモ: `シェルアーマー` になっていた。
  - メガムクホーク: `いかく` のままだった。
  - メガペンドラー: `かそく` のままだった。

### 実施した修正

- `src/data/json/pokemon-mega.json`
  - メガライボルト: `いかく` へ復旧。
  - メガバシャーモ: `かそく` へ復旧。
  - メガムクホーク: `あまのじゃく` へ修正。
  - メガペンドラー: `シェルアーマー` へ修正。
- `tests/data/data-integrity.test.ts`
  - 上記4件の特性を固定テスト化し、同じ誤適用を検知できるようにした。

### 判断メモ

- 今後、同じ特性名を持つ複数メガ個体を修正する場合は、特性文字列の単純置換ではなく `key` 単位で確認する。
- 今回は本番データの誤りなので、バージョン更新なしで修正デプロイする。

## 2026-06-18: 攻守シミュレーションHP補正順序修正 / エレクトロビーム追加

### 依頼内容

- 攻守シミュレーションで、攻撃技の打ち合いの間に定数回復・定数ダメージを入れると、定数回復が無条件で最末尾に送られる。
- 定数回復・定数ダメージを操作順通りに並べてシミュレーションできるようにする。
- 未実装だった技 `エレクトロビーム` を追加する。
- ここまでの修正を本番デプロイ対象に含める。

### 実施した修正

- `src/presentation/components/results/DamageProgressionPanel.tsx`
  - `イベント追加` に `HP補正` グループを追加し、防御側/攻撃側それぞれのダメージ・回復を時系列イベントとして挿入できるようにした。
  - 攻撃側の技行には `+防ダメ` / `+防回復`、防御側から受ける技行には `+攻ダメ` / `+攻回復` のクイック挿入ボタンを追加した。
  - 背景効果側の `HP直接補正` は最終補正として残し、順序が必要な場合はイベント側を使う案内に更新した。
- `src/presentation/store/progressionStore.ts`
  - HP補正イベントを任意位置へ追加できるアクションを追加。
  - 防御側HP補正イベントも時系列結果へ影響するものとして判定するようにした。
- `tests/presentation/progressionStore.test.ts`
  - HP補正イベントが指定位置へ挿入されること、防御側HP補正が時系列影響ありとして扱われることを固定テスト化。
- `src/data/json/moves.json`
  - `エレクトロビーム` / `Electro Shot` を追加。
  - タイプ `でんき`、分類 `特殊`、威力 `130`、命中 `100`、PP `12` とした。
  - 使用後C+1ボタンを出すため `selfStatDrop: { stat: "spa", stages: 1 }` を設定。
- `src/data/i18n/ja.json`
  - `electro shot` → `エレクトロビーム` の和訳を追加。
- `tests/data/data-integrity.test.ts`
  - `エレクトロビーム` のタイプ・分類・威力・命中・PP・C+1を固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts tests/presentation/progressionStore.test.ts tests/domain/BattleSequenceCalc.test.ts`
  - 68 tests passed。
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。
- `npm run build`
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。

### 判断メモ

- `エレクトロビーム` の溜めターン・雨時即発動は単発ダメージ倍率へ直接影響しないため、現状は通常の攻撃技として登録し、使用後のC+1を既存のランク変化ボタンで表現する。
- 攻守シミュレーションで順序が重要なHP補正はイベント時系列へ入れ、背景効果側の `HP直接補正` は従来通り最終補正として扱う。
- 今回はバグ修正と技データ追加のため、バージョン更新なしで修正デプロイする。

## 2026-06-21: サーフゴー特性の英語表記修正

### 発覚内容

- サーフゴーの特性が UI 上で `Good as Gold` のまま表示されていた。
- `abilities.json` の表示名と `pokemon.json` のサーフゴー個体データの両方が英語名を参照していた。

### 実施した修正

- `src/data/json/abilities.json`
  - `Good as Gold` の表示名 `name` を `おうごんのからだ` に変更。
  - `nameEn: "Good as Gold"` と `calcTag: "good-as-gold"` は英語参照・計算タグとして維持。
- `src/data/json/pokemon.json`
  - サーフゴー / `Gholdengo` の特性を `おうごんのからだ` に変更。
- `tests/data/data-integrity.test.ts`
  - サーフゴーの特性が `おうごんのからだ` であることを固定テスト化。
  - 対応する特性データに `nameEn: "Good as Gold"` が残っていることも確認対象にした。

### 検証

- `npm run typecheck`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 31 tests passed。
- `npm run lint`

### 判断メモ

- 表示名だけを日本語化し、英語名・計算タグは既存のデータ連携や内部識別用に残す。
- 今後、英語名が UI に出ているデータ修正では、ポケモン側の参照値と特性/技/道具側の表示名の両方を確認する。

## 2026-06-22: V3.14.1 急所時の防御ランク補正無効化修正

### 発覚内容

- 急所判定時に、防御側の `ぼうぎょ` / `とくぼう` ランク上昇が無視されていなかった。
- 原因は `executeDamageCalculation()` が先に `calculateStats()` でランク込みの実数値を作り、その後 `calculateDamage()` へ渡していたこと。
  - `calculateDamage()` 内では、急所かどうかは分かるが、防御側の元ランク情報がない。
  - そのため、急所補正 1.5倍や壁無効は働いていても、防御側ランク上昇だけが残っていた。

### 実施した修正

- `src/application/usecases/CalculateDamageUseCase.ts`
  - 急所が有効な場合、防御側の `def` / `spd` のプラスランクだけを 0 として実数値を再計算するようにした。
  - 防御側のマイナスランクは維持する。
  - `シェルアーマー` / `カブトアーマー` で急所が無効化される場合は、防御ランク上昇も無視しない。
  - 既存の `てんねん` 処理と競合しないよう、`てんねん` で防御ランクを 0 にした後、急所時のプラスランク無視を適用する順序にした。
- `tests/application/CalculateDamageUseCase.test.ts`
  - 物理技で防御側 `B+2` が急所時に無視されることを固定テスト化。
  - 特殊技で防御側 `D+2` が急所時に無視されることを固定テスト化。
  - 防御側 `B-2` は急所時にも維持されることを固定テスト化。
  - `シェルアーマー` では急所無効に加えて、防御ランク上昇も無視されないことを固定テスト化。
- `package.json` / `package-lock.json`
  - バージョンを `3.14.0` から `3.14.1` に更新。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/application/CalculateDamageUseCase.test.ts tests/domain/DamageCalculator.test.ts tests/domain/pkdxCrossCheck.test.ts`
  - 61 tests passed。
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。
- `npm run build`
  - sandbox 内では esbuild の `spawn EPERM` が出たため、通常権限で再実行。

### 判断メモ

- 急所時に無視するのは防御側のプラス防御ランクのみ。
- 防御側のランク低下は急所時にも攻撃側に有利な状態として残す。
- 急所無効特性がある場合は「急所として成立していない」ため、防御ランク上昇の無視も発生させない。

## 2026-06-24: メガライチュウX/Y 特性修正

### 発覚内容

- メガライチュウX/Y の特性が誤っていた。
- 現状データでは両方とも `サージサーファー` になっていた。
- 正しい特性は、メガライチュウX が `エレキメイカー`、メガライチュウY が `ノーガード`。

### 実施した修正

- `src/data/json/pokemon-mega.json`
  - `mega-raichu-x` の `ability` を `エレキメイカー` に変更。
  - `mega-raichu-y` の `ability` を `ノーガード` に変更。
- `tests/data/data-integrity.test.ts`
  - メガライチュウX/Y の特性を固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 34 tests passed。
- `npm run build`
  - production build passed。

### 判断メモ

- 今回はデータ不備の修正のため、計算ロジック変更は行わない。
- 過去の Reg.M-B メガ特性誤適用と同様に、`key` 単位で固定テストを置いて再発を検知する。

## 2026-06-26: ウェザーボールとメガソーラーの実効天候対応

### 発覚内容

- `ウェザーボール` は通常の場の天候 `field.weather` だけを見ていた。
- 特性 `メガソーラー` が場にいる場合でも、晴れ相当として扱われず、威力100化・ほのおタイプ化・晴れ補正が反映されていなかった。
- `メガソーラー` はメガメガニウムの特性として `pokemon-mega.json` に存在する一方、`abilities.json` 側には未登録だった。

### 実施した修正

- `src/domain/calculators/DamageCalculator.ts`
  - `resolveEffectiveWeather()` を追加。
  - 攻撃側または防御側の特性が `メガソーラー` の場合、実効天候を `はれ` として扱う。
  - `ウェザーボール` の威力100化、タイプ変化、天候補正、`サンパワー` などの天候参照を実効天候ベースに統一。
- `src/domain/calculators/MoveResolution.ts`
  - 実効天候、天候込みの技タイプ、天候込みの表示威力を解決する helper を追加。
  - 計算本体・半減実判定・UI表示で同じ解決結果を使えるようにした。
- `src/application/usecases/CalculateMoveResultsUseCase.ts`
  - 半減実の事前判定で、`ウェザーボール` の変化後タイプを使うようにした。
- `src/presentation/components/moves/MoveMetaChips.tsx`
- `src/presentation/components/moves/MoveSlots.tsx`
  - 技欄のタイプバッジと威力チップが、天候変更に応じて更新されるようにした。
  - `ウェザーボール` は天候なしで `ノーマル / 威力50`、晴れで `ほのお / 威力100`、雨で `みず / 威力100`、砂で `いわ / 威力100`、雪で `こおり / 威力100` と表示される。
- `src/presentation/components/results/DamageResultRow.tsx`
  - 結果行のタイプバッジを天候込みのタイプ表示に変更。
  - `ウェザーボール` には結果行にも `威力50/100` の表示を追加。
- `src/data/json/abilities.json`
  - `メガソーラー` を追加。
  - 既存の英語表示 `Electric Surge` を `エレキメイカー` に変更。
  - メガ個体で参照されていた `おやこあい` / `デルタストリーム` / `ドラゴンスキン` も追加。
- `src/data/json/pokemon.json`
  - バチンウニの特性 `Electric Surge` を `エレキメイカー` に変更。
- `tests/domain/DamageCalculator.test.ts`
  - `メガソーラー` 下の `ウェザーボール` が、通常の `はれ` と同じダメージになることを固定テスト化。
  - 防御側が `メガソーラー` の場合も同様に晴れ扱いになることを固定テスト化。
  - 表示用 helper で、天候ごとの `ウェザーボール` タイプ/威力が正しく解決されることを固定テスト化。
- `tests/data/data-integrity.test.ts`
  - メガポケモンの特性も `abilities.json` に存在することを検証するテストを追加。
  - `メガソーラー` の特性データを固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/domain/DamageCalculator.test.ts tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 82 tests passed。
- `npm run build`
  - production build passed。

### 判断メモ

- `メガソーラー` は天候系特性として、明示天候ではなく実効天候の解決層で扱う。
- 今回は `ウェザーボール` と既存天候参照の整合を優先し、追加の「水技不発」など別仕様は未実装。

## 2026-06-30: じだんだの威力2倍選択対応

### 発覚内容

- `じだんだ` は前のターンに技が失敗していた場合、威力75から威力150になる。
- 現状データでは `power: 75` の固定扱いで、UIから2倍威力を選択できなかった。

### 実施した修正

- `src/data/json/moves.json`
  - `じだんだ` に `powerOptions: [75, 150]` を追加。
  - 既存の `しっぺがえし` / `ダメおし` と同じ手動選択方式で、通常威力と条件達成時威力を切り替え可能にした。
- `tests/data/data-integrity.test.ts`
  - `じだんだ` の基本威力75と `powerOptions: [75, 150]` を固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 37 tests passed。
- `npm run build`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - production build passed。

### 判断メモ

- 条件「前のターンに技が失敗」はバトル履歴依存のため、既存の可変威力技と同じく自動判定ではなく手動選択方式にする。

## 2026-07-03: V3.15.0 マルチエージェント総点検で発見したバグ群

### 進め方

- Fable 5 が司令塔となり、調査を Opus 4.8（ドメイン層）/ Sonnet 5（プレゼンテーション層・リファクタ分析）に並列委任、修正を Opus 4.8 / Sonnet 5 / Haiku 4.5 に振り分けた。
- 並列エージェント間のファイル競合は担当ファイルの禁止リストで防止した。

### 発見・修正したバグ

1. **きしかいせい/じたばた のオフバイワン**（`SpecialMoveCalc.ts`）
   - `p = floor(48 × HP/maxHP)` の威力100帯が `p < 9` になっており、p=9（例: HP38/192 = 18.75%）が誤って威力80になっていた。canonical は p∈[5,9]→100。`p < 10` に修正。
2. **急所時の攻撃側負ランク無視が未実装**（`CalculateDamageUseCase.ts`）
   - V3.14.1 で防御側の正ランク無視は実装済みだったが、Gen 9 では攻撃側の A/C 下降ランクも急所時に無視される。`effectiveCritical` 時に `atk/spa` を `Math.max(0, rank)` でクランプ（てんねん処理の後段、防御側と対称のパターン）。
3. **`hex` 分岐の恒真条件**（`SpecialMoveCalc.ts`）
   - `if (attackerStatus != null || ctx.defenderStats)` の後者は常に truthy で常時2倍。`special: "hex"` は moves.json から撤去済み（powerOptions 方式に移行済み）のためデッドコードとして分岐と `'hex'` タグを削除。
4. **反動技の両者同時瀕死が「攻撃側生存」扱い**（`BattleSequenceCalc.ts`）
   - `attack` イベントで `nd0 <= 0`（防御側撃破）を反動死判定より先に吸収しており、「相手を倒しつつ反動で自分も倒れる」ロールが攻撃側生存に計上されていた。第3吸収バケット `bothFaint` を追加し、表示値は 撃破率 = `ko + bothFaint`、攻撃側瀕死率 = `faint + bothFaint`、不変条件 `ko + faint + bothFaint + bothAlive = 1`。`incoming` の対称ケース（被ダメ側の反動）も同時修正。
5. **おやこあい急所込みパスできのみターン境界が2倍進行**（`useAccumulatedDamage.ts` / `BattleSequenceCalc.ts`）
   - 急所込みパスは親・子を2つの `attack` イベントに分割するため、はんすう/しゅうかくのターン境界処理が1ターンで2回走っていた。`attack` イベントに `noTurnBoundary?: true` を追加し、親ヒットではターン終了処理を抑止。
6. **アクティブタブの複製で編集が巻き戻る**（`sessionStore.ts`）
   - `duplicateTab` が保存前の `tabs` 配列からスナップショットを取っていたため、アクティブタブ複製時に「最後のタブ切替時点」の状態が複製され、`restoreState` でライブUIも巻き戻った。アクティブタブ複製時は `snapshotLiveState()` を複製元とするよう修正。
7. **リロードで直近編集が消える**（`sessionStore.ts` / `Calculator.tsx`）
   - タブは localStorage 永続化されるのにスナップショット保存はタブ操作時のみだった。`saveActiveTabSnapshot()` を追加し `beforeunload` / `pagehide` で自動保存（多重登録ガード付き）。

### 健全性確認（問題なしと判定した項目）

- スナップショット/攻守交代 `pick` のフィールド網羅性: pokemonStore 28・progressionStore 10・fieldStore 7 フィールドを全数突合し欠落ゼロ。
- KO確率DP・きのみ状態機械（berryUnit パッキング）・丸め順序（フィールド補正→乱数→急所→STAB→相性→やけど）・16段階乱数はすべて正確。確率保存も検証済み。
- `any` 0件、テストの `.only`/`.skip` 0件、V3.8.0 ストア統合の残骸なし。

### 判断メモ

- 累積ビュー（`useAccumulatedDamage`）が `incoming` の drain/recoil による防御側HP変化を無視する件は、「累積=防御側のみ追跡」という設計上の割り切りとして今回は据え置き（シーケンス出力側は正確）。
- `useAccumulatedDamage` / `useBattleSequence` の attack 展開ロジック共通化は、V3.8.1 の痛み分けバグ再発リスクがあるため見送り（将来はモードを引数で明示する設計で実施すること）。
- `calcCombinedKoProbability` はプロダクションから未参照だが、2Dエンジンとの整合性検証オラクルとしてテストが使用しているため削除しない。

## 2026-07-04: やまあらし追加

### 発覚内容

- 技 `やまあらし` / `Storm Throw` が公開用 `moves.json` に未収録だった。
- raw データ側には存在しており、仕様は `かくとう` / `物理` / 威力60 / 命中100 / 確定急所。

### 実施した修正

- `src/data/json/moves.json`
  - `やまあらし` を追加。
  - `alwaysCrit: true` を設定し、既存の確定急所処理に乗せた。
  - PP は既存の Champions 向け技データで raw PP10 相当の物理技が `12` で入っていることに合わせ、`pp: 12` とした。
- `tests/data/data-integrity.test.ts`
  - `やまあらし` のタイプ・分類・威力・命中・PP・確定急所を固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 38 tests passed。
- `npm run build`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - production build passed。

### 判断メモ

- 確定急所の計算経路は `トリックフラワー` などで既に実装済みのため、今回は技データ追加で対応する。

## 2026-07-04: すなのちから表記修正

### 発覚内容

- 特性 `すなのちから` が一部データで `サンドフォース` と表記されていた。
- `abilities.json` には `すなのちから` と `サンドフォース` の重複エントリがあり、通常ポケモン側にも `サンドフォース` 参照が残っていた。
- 計算ロジックは `すなのちから` を参照しているため、`サンドフォース` 表記の個体では砂嵐時の威力補正が漏れる可能性があった。

### 実施した修正

- `src/data/json/abilities.json`
  - 重複していた `サンドフォース` エントリを削除し、`Sand Force` の日本語名を `すなのちから` に統一。
- `src/data/json/pokemon.json`
  - 通常ポケモン側の `サンドフォース` 参照を `すなのちから` に統一。
  - 既に `すなのちから` と `サンドフォース` が併記されていた個体は重複を削除。
- `src/data/i18n/ja.json`
  - `sand force` の和訳を `すなのちから` に変更。
- `tests/data/data-integrity.test.ts`
  - `Sand Force` の表示名が `すなのちから` であること、ポケモン側と特性側に `サンドフォース` が残らないことを固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 39 tests passed。
- `npm run build`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - production build passed。

### 判断メモ

- raw データは外部由来の英語データとして保持し、公開用 JSON と i18n のみ修正対象にした。

## 2026-07-05: おもてなし表記修正とたいねつ炎半減実装

### 発覚内容

- チャデス / ヤバソチャの特性 `おもてなし` が、公開用 `pokemon.json` で `Hospitality` のまま表示されていた。
- `abilities.json` 側でも `Hospitality` の表示名が英語のままだった。
- 特性 `たいねつ` はデータ上存在するが、防御側が受けるほのお技を半減する計算処理が未実装だった。

### 実施した修正

- `src/data/json/abilities.json`
  - `Hospitality` の表示名を `おもてなし` に変更。
  - `nameEn: "Hospitality"` と `calcTag: "hospitality"` は内部識別用として維持。
- `src/data/json/pokemon.json`
  - チャデス / ヤバソチャの特性を `おもてなし`, `たいねつ` に統一。
- `src/data/i18n/ja.json`
  - `hospitality` → `おもてなし` の和訳を追加。
- `src/domain/calculators/DamageCalculator.ts`
  - 防御側特性 `たいねつ` かつ実効技タイプが `ほのお` の場合、ダメージを 0.5 倍にする処理を追加。
- `tests/data/data-integrity.test.ts`
  - チャデス / ヤバソチャの特性と `Hospitality` の日本語表示名を固定テスト化。
- `tests/domain/DamageCalculator.test.ts`
  - `たいねつ` がほのお技を半減し、非ほのお技には影響しないことを固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts tests/domain/DamageCalculator.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 88 tests passed。
- `npm run build`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - production build passed。

### 判断メモ

- `おもてなし` はダブル向けの回復特性であり、単発ダメージ計算への直接倍率影響はないため、今回は表示名とデータ整合性のみ修正した。
- `たいねつ` の判定には `moveType` を使うため、スキン系やウェザーボールなどで変化した後の実効タイプにも対応する。

## 2026-07-08: みずしゅりけん攻撃回数修正

### 発覚内容

- 技 `みずしゅりけん` / `Water Shuriken` が、公開用 `moves.json` で `multiHit: { type: "fixed", count: 3 }` として登録されていた。
- 本来は通常の2〜5回連続技系統であり、確定3発ではない。

### 実施した修正

- `src/data/json/moves.json`
  - `みずしゅりけん` の `multiHit` を `{ type: "variable" }` に変更。
  - 既存の変動連続技ロジックに乗せ、通常時は2〜5回、スキルリンク時は5回、いかさまダイス時は4〜5回として扱われるようにした。
- `tests/data/data-integrity.test.ts`
  - `みずしゅりけん` が `multiHit: { type: "variable" }` であることを固定テスト化。

### 検証

- `npm run typecheck`
- `npm run lint`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - 41 tests passed。
- `npm run build`
  - sandbox 内では設定ファイル探索時に `Access is denied` が出たため、通常権限で再実行。
  - production build passed。

### 判断メモ

- 今回は技データの誤りであり、連続技の計算・UI側の実装変更は不要。

## 2026-07-18: ちからずくの追加効果技1.3倍補正を実装

### 発覚内容

- 特性 `ちからずく` はデータ上存在していたが、ダメージ計算側に1.3倍補正が実装されていなかった。
- 公開用の技データにも「追加効果を持つ技か」を示す情報がなく、`かみなりパンチ` などを対象判定できなかった。

### 実施した修正

- `MoveData` / `MoveRecord` に `hasSecondaryEffect?: boolean` を追加。
- Showdown技データの `secondary` / `secondaries` を基に、公開対象技へ追加効果フラグを反映。
  - `moves-filtered.json`: 132件
  - `moves.json`: 139件
- `DamageCalculator.ts` で、攻撃側特性が `ちからずく` かつ `hasSecondaryEffect` が有効な場合にダメージを1.3倍にする処理を追加。
- データ生成スクリプトにも同判定と引き継ぎ処理を追加し、再生成時にフラグが失われないようにした。
- `かみなりパンチ` に補正が適用され、`じしん` には適用されない回帰テストを追加。

### 検証

- `npm run typecheck`
- `npm run test -- --run tests/domain/DamageCalculator.test.ts tests/data/data-integrity.test.ts`
  - 92 tests passed。
- `npm run test`
  - 13 files / 236 tests passed。
- `npm run lint`
- `npm run build`

### 判断メモ

- 追加効果そのものの発生処理はダメージ計算ツールの範囲外であり、今回は `ちからずく` の威力補正判定に必要なメタデータのみ追加した。

## 2026-07-18: ちからずく実画面経路とこんじょう状態異常補正を再修正

### 発覚内容

- 前回追加した `ちからずく` 判定は、計算ロジック側で誤って `ちからづく` と比較していた。
- 公開データおよびUIから渡される正式な特性名は `ちからずく` のため、実画面では文字列が一致せず1.3倍補正が発動しなかった。
- `こんじょう` の状態異常時1.5倍処理は存在したが、やけど時は後段で物理ダメージ0.5倍も適用され、やけど半減を無視する仕様になっていなかった。

### 実施した修正

- `DamageCalculator.ts`
  - ちからずくの比較文字列を公開データと同じ `ちからずく` に修正。
  - `こんじょう` 発動中は物理技へのやけど0.5倍補正を適用しないよう修正。
  - どく・もうどく・まひ・ねむりを含む状態異常時の物理攻撃1.5倍処理は既存実装を維持。
- `DamageCalculator.test.ts`
  - ちからずくの正式表記で追加効果技に補正が乗ることを修正。
  - こんじょう＋どくで物理火力が上昇することを追加。
  - こんじょう＋やけどのダメージが、こんじょう＋どくと同一になることを追加。
- `CalculateMoveResultsUseCase.test.ts`
  - リポジトリの実技データを通し、かみなりパンチ＋ちからずくが上昇する統合テストを追加。
  - UI相当の入力経路で、こんじょう＋どくの上昇とやけど半減無視を確認する統合テストを追加。

### 検証

- `npm run typecheck`
- `npm run test -- --run tests/domain/DamageCalculator.test.ts tests/application/CalculateMoveResultsUseCase.test.ts`
  - 56 tests passed。
- `npm run test`
  - 13 files / 240 tests passed。
- `npm run lint`
- `npm run build`

### 判断メモ

- 今回は単体計算だけでなく、実際に画面が使用する `MoveRepository -> CalculateMoveResultsUseCase -> DamageCalculator` の経路を回帰テスト化した。

## 2026-07-18: どくづきのてつのこぶし誤適用を修正

### 発覚内容

- 公開用 `moves.json` の `どくづき` / `Poison Jab` に、誤って `flags.punch: true` が設定されていた。
- `DamageCalculator` はパンチ属性を正しく参照していたため、この誤データにより `てつのこぶし` と `パンチグローブ` の威力補正が適用されていた。
- Showdown由来の `moves-filtered.json` では `punch: false` であり、公開用データだけに古い手動設定が残っていた。

### 実施した修正

- `src/data/json/moves.json`
  - `どくづき` の `flags.punch` を `false` に修正。
  - パンチ属性を生成元と全件比較し、同じ不整合があった `むしくい` も `false` に修正。
- `scripts/build-final-data.ts`
  - データ再生成時は `flags.punch` をフィルタ済みShowdownデータから同期し、古い公開データの誤設定を引き継がないようにした。
- `tests/data/data-integrity.test.ts`
  - `かみなりパンチ=true`、`どくづき=false`、`むしくい=false` を固定テスト化。
- `tests/application/CalculateMoveResultsUseCase.test.ts`
  - 実技データ経由で、てつのこぶしがかみなりパンチだけを強化し、どくづきには影響しないことを固定テスト化。

### 検証

- 公開データとフィルタ済みデータのパンチ属性を全件比較: 差分0件。
- `npm run typecheck`
- `npm run test -- --run tests/data/data-integrity.test.ts tests/application/CalculateMoveResultsUseCase.test.ts`
  - 48 tests passed。
- `npm run test`
  - 13 files / 242 tests passed。
- `npm run lint`
- `npm run build`

### 判断メモ

- `てつのこぶし` の計算ロジック変更は不要で、技属性データと再生成時の同期方法を修正した。

## 2026-08-01: ボーンラッシュのChampions固有威力を修正

### 発覚内容

- `ボーンラッシュ` / `Bone Rush` の1発あたりの威力が、Pokemon Championsでは30であるのに、従来作品由来の25として登録されていた。
- 公開用 `moves.json` だけでなく、Showdown rawデータから生成した `moves-filtered.json` も25だったため、公開データのみ直すと再生成時に戻る可能性があった。

### 実施した修正

- `scripts/filter-champions-data.ts`
  - `CHAMPIONS_MOVE_POWER_OVERRIDES` を追加し、`bonerush` の威力を30へ上書き。
- `src/data/filtered/moves-filtered.json`
  - ボーンラッシュの威力を25から30へ修正。
- `src/data/json/moves.json`
  - 公開用ボーンラッシュの威力を25から30へ修正。
  - 2〜5回の変動連続技設定は維持。
- `tests/data/data-integrity.test.ts`
  - ボーンラッシュが威力30かつ変動連続技であることを固定テスト化。

### 検証

- `npm run typecheck`
- `npm run test -- --run tests/data/data-integrity.test.ts`
  - 45 tests passed（V3.16.1統合後）。
- `npm run test`
  - 14 files / 256 tests passed（V3.16.1統合後）。
- `npm run lint`
- `npm run build`

### 判断メモ

- rawデータは従来作品の参照元として変更せず、Champions固有差分を生成処理の明示的なオーバーライドとして管理する。

## 2026-08-01: ばけのかわ対変動連続技の加重ダメージを修正

### 発覚内容

- `ボーンラッシュ` などの2〜5回技を、特性 `ばけのかわ` が有効なミミッキュへ使用すると、変動連続技の分岐が無効化されて「全弾無効」と表示されていた。
- 個別技表示のダメージ・期待値・KO率が0になり、加算イベントにもヒット数分布が保存されないため、残り1〜4発のダメージが累積へ反映されていなかった。

### 実施した修正

- `DamageResultRow.tsx` / `VariableMultiHitPanel.tsx`
  - ばけのかわで1発目を0ダメージとし、残り1〜4発を通常の2〜5回分布で加重計算。
  - 個別技のダメージ範囲、期待ダメージ、KO率、連続技詳細を同じ分布から表示。
  - スキルリンクは残り4発、いかさまダイスは残り3〜4発として表示。
  - ばけのかわ解除時の最大HP1/8固定ダメージを考慮したKO判定を、連続技詳細にも適用。
- `buildAttackPayload.ts` / `progressionStore.ts`
  - ばけのかわ相手でも `variableHitDist` を保持し、`firstHitNullified` を加算イベントへ保存。
  - 加算欄の最小・最大ダメージを残り1〜4発基準で保存。
- `useAccumulatedDamage.ts` / `useBattleSequence.ts`
  - 加算・時系列計算で最初の使用だけ1発目を無効化し、使用回数を増やした2回目以降は通常の2〜5発へ戻す。
  - 通常ダメージと各発独立の急所込み分布の両方へ適用。
- `RollAggregation.ts`
  - ばけのかわ対変動連続技の16乱数詳細は、全0ではなく最少残弾の1発分を表示。

### 回帰テスト

- 標準2〜5回分布で、初撃無効後が10/20/30/40ダメージ（確率1/3, 1/3, 1/6, 1/6）になることを追加。
- 加算ペイロードがヒット数分布と初撃無効フラグを保持し、残り1〜4発の範囲を保存することを追加。
- 同一イベントを2回使用した場合、1回目のみ残り1〜4発、2回目は通常2〜5発になることを追加。

### 検証

- `npm run typecheck`
- `npm run test`
  - 15 files / 260 tests passed。
- `npm run lint`
- `npm run build`

### 判断メモ

- 通常時の変動連続技のメイン表示は変更せず、個別技サマリーを加重分布へ切り替えるのは、ばけのかわ発動中だけに限定した。

## 2026-08-01: ばけのかわ解除時の1/8固定ダメージを分布へ統合

### 発覚内容

- 前回修正では、ばけのかわ解除時の最大HP `1/8` ダメージをKO判定用のHP差し引きと別表示にのみ使用していた。
- そのため、ボーンラッシュ等の個別技ダメージ範囲・期待ダメージと、加算ダメージ分布そのものには固定ダメージが含まれていなかった。

### 実施した修正

- 個別技表示
  - ばけのかわで無効化される初撃を0ではなく最大HP `1/8` の固定ダメージとして分布へ組み込んだ。
  - ダメージ範囲、割合、期待ダメージ、KO率、残HP、16乱数表示へ固定ダメージを反映。
  - 急所補正は技ダメージ部分だけに適用し、固定ダメージは通常・急所の両方へ同値で加算。
  - 表示を `内訳: 固定N（計算済み）` に変更し、合計値への二重加算に見えないようにした。
- 加算・時系列
  - `AttackPayload.firstHitFixedDamage` を追加し、ばけのかわ解除時の固定ダメージを保存。
  - 最初の使用だけ固定ダメージを加算し、同一イベントの2回目以降には再加算しない。
  - 変動連続技では初回を `固定1/8 + 残り1〜4発`、2回目以降を通常の2〜5発として展開。
  - 通常分布、急所込み分布、時系列計算の全経路へ反映。

### 回帰テスト

- HP200のミミッキュへ1発10ダメージの2〜5回技を当てた場合、初回分布が35/45/55/65になることを固定。
- 初回期待ダメージが `140/3`、2回目の分布が固定ダメージなしの20/30/40/50へ戻ることを固定。

### 検証

- `npm run typecheck`
- `npm run test`
  - 15 files / 260 tests passed。
- `npm run lint`
- `npm run build`

## 2026-08-02: サイコショックへの砂嵐いわタイプ補正誤適用を修正

### 発覚内容

- サイコショック／サイコブレイクは特殊技だが、防御側の特防Dではなく防御Bを参照する。
- 従来の `resolveDef()` は参照値としてBを選んだ後も、砂嵐補正を技カテゴリ `特殊` で判定していたため、いわタイプのD1.5倍補正がBへ誤適用されていた。

### 実施した修正

- `SpecialMoveResult` に `effectiveDefStat: 'def' | 'spd'` を追加。
- `psyshock` タグは防御実数値とともに `effectiveDefStat: 'def'` を返すようにした。
- `DamageCalculator.resolveDef()` は、元の物理／特殊カテゴリではなく、解決済みの参照防御ステータスで以下を判定するよう変更。
  - 砂嵐時のいわタイプD1.5倍はD参照時のみ。
  - 雪時のこおりタイプB1.5倍はB参照時のみ。
  - とつげきチョッキのD1.5倍はD参照時のみ。
  - ふしぎなうろこのB1.5倍はB参照時のみ。

### 回帰テスト

- サイコショックは、いわタイプ相手でも砂嵐の有無でダメージが変わらないことを追加。
- 通常の特殊技には砂嵐のいわタイプD補正が適用されることを追加。
- サイコショックには雪のこおりタイプB補正が適用されることを追加。
- サイコショックにはとつげきチョッキのD補正が適用されないことを追加。

### 検証

- `npm run typecheck`
- `npm run test`
  - 15 files / 264 tests passed。
- `npm run lint`
- `npm run build`

## 2026-08-07: 持ち物データの欠落調査と19件追加（しろいハーブ等）

### 発覚内容

- X のユーザーから「持ち物リストにしろいハーブがない」との報告。
- 攻略サイト3件（GameWith / Game8 / アルテマ）の Pokemon Champions 持ち物一覧が完全一致していたため、これを基準に `items.json`（131件）を照合したところ、Champions に存在する持ち物のうち19件が未収録だった。
- 併せて `ようせいのはね` が誤記で、正式表記は `ようせいのハネ`（カタカナ）だった。

### 実施した修正

- `src/data/json/items.json`
  - 19件追加: しろいハーブ / せんせいのツメ / メンタルハーブ / おうじゃのしるし / きあいのハチマキ / かいがらのすず / こうかくレンズ / フォーカスレンズ / ひかりのねんど / くろいてっきゅう / きれいなぬけがら / おおきなねっこ / でんきだま / あついいわ / つめたいいわ / さらさらいわ / しめったいわ / ヒメリのみ / オレンのみ
  - `ようせいのはね` → `ようせいのハネ` に修正。
- `src/domain/calculators/DamageCalculator.ts`
  - `typeBoostItems` を `ようせいのハネ` に更新。既存の保存済みセッション/登録個体との互換のため旧表記 `ようせいのはね` もレガシーエイリアスとして残す。
  - でんきだま: 攻撃側がピカチュウかつ所持時に攻撃・特攻の実数値2倍。`DamageCalcInput.attackerName` を追加し、`CalculateDamageUseCase` → `CalculateMoveResultsUseCase` → `useDamageCalc` / `useBattleSequence` へ伝搬。
  - くろいてっきゅう: 防御側所持時に接地扱い（うちおとす/じゅうりょくと同じ `grounded` 判定に追加）。
- `src/presentation/components/results/DamageResultRow.tsx`
  - こうかくレンズ: 命中率 ×1.1（じゅうりょく 5/3 と乗算、上限100%）。期待ダメ・KO率・変動連続技パネルに反映。
- `src/domain/calculators/DrainCalc.ts` / `BattleSequenceCalc.ts` / `useBattleSequence.ts`
  - おおきなねっこ: 吸収回復量に `floor((heal×5324+2047)/4096)` の固定小数点ブースト（Showdown `modify(heal, 1.3)` と同一丸め）。`calcDrainHeal` / `calcDrainRange` に `boosted` 引数を追加し、結果行の吸収表示とシーケンスエンジン（`SeqEvent.drainBoosted`）で共有。被ダメ側が所持する場合は防御側の持ち物で判定。
- テスト
  - `data-integrity.test.ts`: 19件の存在と `ようせいのハネ` の表記を固定テスト化。
  - `DamageCalculator.test.ts`: でんきだま（ピカチュウ限定・物理/特殊）、くろいてっきゅう（ひこうにじしんが当たる）、ようせいのハネ＋旧表記の双方が有効。
  - `DrainCalc.test.ts` / `BattleSequenceCalc.test.ts`: おおきなねっこブースト（100×0.5→50→65）と最低1保証。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 18ファイル 307件全パス（+10件）
  - 注: 並行セッションの `tests/prefill/`（skip 1件）と `.claude/worktrees/` が全体実行に混入するため `--dir tests` で実行。
- `npm run build`
- ブラウザで持ち物欄に「しろい」入力 → 「しろいハーブ」が候補表示されることを確認。

### 判断メモ

- 逆に Champions に存在しない持ち物（こだわりハチマキ / こだわりメガネ / とつげきチョッキ / ゴツゴツメット / じゃくてんほけん / プレート / ジュエル 等 約50件、2026-06-16 の本編準拠拡張で追加）は今回削除しない。将来レギュレーションでの解禁可能性を考慮し、絞り込みはユーザー判断待ち。
- かいがらのすず（与ダメ1/8回復）は「全技の結果行に回復表示を追加する」規模の拡張になるため見送り。必要になれば吸収表示の経路を流用して対応する。
- 今回はデータ追加とそれに伴う計算反映のためバージョンは 3.17.1 据え置き。

## 2026-08-07: フェイタルクロー追加

### 発覚内容

- オオニューラの専用技 `フェイタルクロー` / `Dire Claw` が公開用 `moves.json` に未収録だった（X のユーザー報告）。

### 実施した修正

- `src/data/json/moves.json`
  - `フェイタルクロー` を追加（どく / 物理 / 威力80 / 命中100 / PP16 / 接触 / 追加効果あり＝ちからずく対象）。
  - Champions では追加効果（どく・まひ・ねむりのいずれか）の発生率が30%に引き下げられているが、ダメージ計算外のためデータ上は `hasSecondaryEffect: true` のみ反映。
  - 切る属性は `false`。攻略サイトの一部に「切り」表記があるが、Showdown / Bulbapedia とも Dire Claw は切る技ではなく、きれあじの対象外。
- `src/data/i18n/ja.json`: `dire claw` → `フェイタルクロー` の和訳を追加。
- `tests/data/data-integrity.test.ts`: タイプ・分類・威力・命中・PP・接触・非切りを固定テスト化。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 18ファイル 308件全パス
- `npm run build`

### 判断メモ

- `powerOptions` 等の特殊処理は不要な通常攻撃技として登録。バージョンは 3.17.1 据え置き。

## 2026-08-17: V3.17.2 総合累積と攻守シミュレーションの痛み分け矛盾を修正

### 発覚内容

- メガゲンガー vs カバルドン（おにび→じしん被ダメ→痛み分け→じしん被ダメ→たたりめ）で、攻守シミュレーションは撃破84.4%と正しく出る一方、総合累積が「倒せない」（166〜189）と矛盾表示になっていた（Xユーザー報告）。
- 原因: `useAccumulatedDamage` は「防御側のみ追跡」の簡易モードで、痛み分けをイベントの手入力値 `attackerHp`（累積時HP、挿入時の攻撃側最大HP=159）で計算していた。攻撃側がじしん2発＋砂ダメで実際は60〜74まで減っている状態を無視し、floor((159+202)/2)=180 と防御側HPを過大に残していた。V3.5.0（2Dエンジン以前）の設計の名残。

### 実施した修正

- **計算源の一本化**: `hasSequenceImpact` が真（被ダメ・痛み分け・攻撃側定数等が存在）の場合、`useAccumulatedDamage` は `useBattleSequence` と同じ攻撃側HP追跡の2Dシーケンス結果から防御側周辺分布（`extractDefenderDamageDistribution`）と撃破率（`defenderKoProb`、両者瀕死込み）を導出する。純粋な加算のみの場合は従来の固定攻撃側パスを維持（結果不変）。シーケンス解決不能時は従来パスへフォールバック。
- **急所込みパス**: `useBattleSequence` に `critResult` を追加。攻撃イベントのダメージ分布だけを急所混合（mixToMap）に差し替えた並行イベント列で2回目のエンジン実行を行う。急所混合が結果を変えない構成では実行をスキップ。
- **攻撃展開の共通化**: `src/presentation/hooks/expandAttackEvent.ts` を新設し、attack イベント→SeqEvent 展開（usages・マルチスケイル/半減実・変動連続・ばけのかわ・おやこあい・急所混合）を集約。V3.15.0 の教訓に従い、累積（`accumFixedAttacker`）/シーケンス（`sequenceTrackedAttacker`）のモードを**明示的な必須引数**とした。
- **UI**: 痛み分けイベントの「累積時HP」入力欄を撤去し「両者のHPを平均化（追跡中のHPで自動計算）」の固定表示へ（`EventRow.tsx`）。`AccumExportButton` も「痛み分け（両者HP平均化）」表記に変更。ストアの `attackerHp` フィールドとエンジンの `painSplit.attackerHp` 引数は保存データ互換のため残置。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 19ファイル 311件全パス（+3件: 陳腐化した累積時HPでも追跡HPで KO=1.0 になる回帰再現・加算のみ高速パスの非回帰・統合モードの急所込み）
- `npm run build`
- ブラウザQA: 「じしん加算→すてみタックル被ダメ→痛み分け→じしん加算」で総合累積 88.2% ＝ シミュレーション撃破 88.2% の一致を確認。

### 判断メモ

- 統合モードの累積ダメージ範囲は「攻撃側が生存している分岐」の防御側周辺分布（撃破質量は最大HPしきい値へ集約、従来と同じ簡潔優先）。撃破率は両者瀕死込みの完全な値を保持。
- `defenderStartHp` はシーケンス表示がある構成では総合累積にも反映されるようになった（従来は無視）。
- バージョンを 3.17.2 に更新。

## 2026-08-27: ヒスイジュナイパーと専用技「3ぼんのや」を追加

### 発覚内容

- ヒスイジュナイパーと専用技 `3ぼんのや` / `Triple Arrows` が未収録だった（ユーザー報告）。

### 実施した修正

- `src/data/json/pokemon.json`
  - `ヒスイジュナイパー` を追加（くさ/かくとう、特性しんりょく/きもったま、H88/A112/B80/C95/D95/S60、体重37.0kg、id=10501。ヒスイ系の既存採番 10502〜10504 の直前に配置）。
- `src/data/json/moves.json`
  - `3ぼんのや` を追加（かくとう / 物理 / 威力90 / 命中100 / PP12 / 接触 / `critChance: 1`（急所ランク+1）/ `hasSecondaryEffect: true`（50%B低下・30%ひるみ→ちからずく対象））。
  - B低下・ひるみ自体はダメージ計算外のためフラグのみ。防御低下は既存の手動ランク操作で表現する。
- `src/data/i18n/ja.json`: `triple arrows` → `3ぼんのや` を追加。
- `tests/data/data-integrity.test.ts`: 両者の種族値・タイプ・特性・技仕様を固定テスト化。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 19ファイル 313件全パス（+2件）
- `npm run build`
- ブラウザ: ヒスイジュナイパー選択→3ぼんのや設定で、種族値・急所1/8バッジ・かくとう2倍（対ガルーラ 114〜134/207）を確認。

### 判断メモ

- 接触あり（Showdown / Bulbapedia 準拠。かたいツメ・ゴツゴツメット等の接触判定に影響）。切る属性なし。バージョン更新なしの修正デプロイ。

## 2026-09-01: 最大ダメージサマリーと個別技行のばけのかわ乖離を修正

### 発覚内容

- マニューラ（いのちのたま・トリプルアクセル）vs ミミッキュ（ばけのかわ有効）で、上部の最大ダメージサマリーが 133〜161（乱数1発81.3%）、個別技行が 127〜150（乱数1発50.0%）と食い違っていた（Xユーザー報告）。
- 原因: `DamageSummaryHeader` は `MoveResult` の生の `result.min/max/koResult` を最大技の選定・表示に使用しており、個別技行（`DamageResultRow`）だけが適用している表示補正 — ばけのかわ1発目無効＋解除時 `floor(HP/8)` 固定ダメの分布統合・おやこあい子ロール・固定連続技の合算・くだけるよろい/じきゅうりょくの per-hit ロール・変動連続技の加重サマリー・KO再計算 — を通していなかった。2026-08-01 の「ばけのかわ対変動連続技」修正が個別行側にのみ適用され、サマリー側が取り残されていた。

### 実施した修正

- **`src/presentation/hooks/computeMoveDisplaySummary.ts`（新規）**: 個別技行の通常（非急所）表示計算を React 非依存の純関数として抽出。入力は `MoveResult` 一式＋文脈（`multiHit` / `isParentalBond` / `isDisguiseIntact` / 変動連続分布）、出力は `min/max/percent/koResult/各種ロール/固定ダメ/変動サマリー`。
- **`DamageResultRow.tsx`**: 約60行のインライン計算を `displaySummary`（急所トグル追随）と `critDisplaySummary` の2呼び出しに置換。既存ローカル名を維持したため JSX・`buildAttackPayload`・`VariableMultiHitPanel` の呼び出しは無変更。式は逐語移設で出力は不変（`buildAttackPayload.test.ts` が無修正でパス）。
- **`DamageSummaryHeader.tsx`**: 攻守ストアから文脈（特性・持ち物・ばけのかわ有効）を購読し、全技を同ヘルパーで評価。最大技の選定を「生の max」→「補正後の max」に変更し、範囲・KO ラベル・バー・残HP をすべて補正後の値で表示。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 20ファイル 323件全パス（+10件: 段階連続×ばけのかわで「チップ+2発目以降」になる・非ばけのかわは生値一致・固定/変動連続・おやこあい・マルチスケイル素ダメ・「補正後 max ≠ 生 max」の選定回帰）
- `npm run build`
- ブラウザQA（報告と同構成）: ヘッダーと個別行が 97〜112（/130・確定2発・残HP18〜33）で完全一致。単発技は「全弾無効 固定16」でヘッダー選定からも正しく劣後。

### 判断メモ

- ヘルパーは表示都合の集計のため `presentation/hooks/` に配置（`expandAttackEvent.ts` の先例に合わせた純関数）。
- サマリーは通常（非急所）値を表示する既存仕様を維持。急所側の集計は個別行の急所トグル用に同ヘルパーの別呼び出しで共有。
- バージョンは 3.17.2 据え置きの修正デプロイ。

## 2026-09-05: V3.18.2 可変威力技（けたぐり・ヘビーボンバー等）の威力表示を動的化

### 発覚内容

- けたぐり・くさむすび・ジャイロボール・ヘビーボンバーの威力表示が技スロット・結果行・検索候補のすべてで「威力1」に固定されていた（ユーザー報告）。
- 原因: これらは `moves.json` の威力がプレースホルダー `1` で、実威力はダメージ計算エンジン内部（`SpecialMoveCalc.resolveSpecialMove`: 相手体重テーブル・体重比・素早さ比）で解決される。表示側はエンジンを通さず `move.power` をそのまま出していた。
- 併発: つけあがる／アシストパワーは基礎値20固定表示、powerOptions 技（ハードプレス・はたきおとす等）の結果行は選択値ではなく基礎値を表示、防御側「被ダメ用の技」のチップは攻撃側の特性で天候タイプを誤解決していた。

### 実施した修正

- **`src/domain/calculators/MovePowerResolution.ts`（新規）**: `resolveBasePower(ctx)` — `resolveSpecialMove` →ウェザーボール100→`move.power ?? 0` の順で基礎威力を解決する純関数。じゅうでん／メトロノーム／Gのちからの倍率は含めない（「威力」表示は基礎威力の慣例を維持）。
- **`DamageCalculator.ts`**: 私有 `resolveBasePower` を廃止し共有関数へ委譲（`resolveInputBasePower`）。`calculateDamage` が `basePower` を一度だけ解決して `DamageResult.basePower`（新規必須フィールド）に格納。エンジンの数値は不変。
- **`CalculateMoveResultsUseCase.ts`**: 段階連続技の合算結果にも `basePower`（1発目代表値）を伝搬。
- **`DamageResultRow.tsx`**: 威力バッジを「特殊処理あり or powerOptions あり or 解決値≠基礎値」で表示し `result.basePower` を出す（従来はウェザーボール限定）。段階連続技は既存の `20→40→60` バッジのみ。
- **`MoveSlots.tsx`**: `side: 'attacker' | 'defender'` prop を追加。攻守ストアから個別セレクタで種族値/SP/性格/ランク/体重/状態異常/特性を取得し、ユースケースと同じ `calculateStats` でランク込み実数値を `useMemo` 構築。防御側パネルでは防御側ストアを攻撃側扱い（`useBattleSequence` の `incoming` と同方向）。表示優先度: powerOptions 選択値 → きしかいせいHP入力値 → `resolveBasePower`。チップの `title` に根拠（「相手体重 100.0kg → 威力100」「体重比 0.9倍 (自分95.0kg / 相手100.0kg) → 威力40」「S比 相手120 / 自分122 → 威力24」「ランク上昇 合計+2 → 威力60」）。
- **`movePowerLabel.ts`（新規）/ `MoveMetaChips.tsx`**: `getPowerLabel` を分離。文脈なし（検索候補）では `low-kick / grass-knot / gyro-ball / heavy-slam` を「威力可変」表示。`powerTitle` prop を追加。
- **`PokemonPanel.tsx`**: 2箇所の `MoveSlots` に `side` を指定。
- データ（`moves.json` のプレースホルダー威力）は変更なし。

### 検証

- `npm run typecheck` / `npm run lint`（警告0）
- `npx vitest run --dir tests`: 29ファイル 462件全パス（+30件: `MovePowerResolution.test.ts` 21件＝体重テーブル境界・体重比境界・ジャイロボール上限150/下限1・つけあがるランク合計・からげんき・ウェザーボール・エンジン整合 `calculateDamage().basePower === resolveBasePower()`・じゅうでん×2 非混入／`moveMetaChips.test.tsx` 9件）
- `npm run build`
- ブラウザQA（ガブリアス95kg vs メガガルーラ100kg）: スロットチップ・結果行バッジともに けたぐり100／ヘビーボンバー40／ジャイロボール24／きしかいせい20（満タン）。検索候補は「威力可変」。防御側パネルのけたぐりは攻撃側体重95kgから威力80。

### 判断メモ

- 表示は基礎威力（倍率前）に統一。じゅうでん等の倍率はダメージ値にのみ反映される既存慣例を維持。
- 副次的にイカサマ・ボディプレス・サイコショック等の特殊処理技にも結果行の威力バッジが付くようになった（情報として正しいため許容。要望があれば可変技のみに絞る）。
- バージョンを 3.18.2 に更新。

## 2026-09-10: V3.19.0 Reg.M-C 対応と Showdown 全件クロスチェックで発見したデータ不備

### 発覚内容

- Reg.M-C の突合中に、既存 `pokemon.json` 825 件・`pokemon-mega.json` 84 件を Showdown `pokedex.ts` と全件比較したところ、以下が判明した。
  - メガグソクムシャの特性が `ききかいひ`（進化前と同じ）で、Champions 実装（かたいツメ）と不一致。体重も 108 のまま（正 148）
  - メガガブリアスの体重 130（正 95）。Legends Z-A 由来メガ 18 件の体重が基本形態値のまま
  - オノノクス・クリムガンに フェアリー が誤付与（過去のヌメルゴン修正と同じパターン）
  - 重複ゴミエントリ: id 946「イッカネズミ / Tandemaus」（Tandemaus と Maushold の特性が混在）、id 965「キョジオーン / Clodsire」（いわ/はがね、Garganacl と Clodsire の特性が混在）、id 993「テツノブジン」（1006 と完全重複）。いずれも国内図鑑番号上は別種の id を占有していた
  - 特性の `name` が英語のままのエントリ 77 件（うち 11 件は和名エントリと重複）
- データ追記エージェントが id 946 を「Tandemaus の誤ラベル」と解釈して種族値を Tandemaus 値へ上書きしたが、正しい対応はエントリ削除（正規の 924 ワッカネズミ／925 イッカネズミが別途存在）だったため、司令塔側で差し戻して削除した

### 実施した修正

- ゴミエントリ 3 件を削除し、`data-integrity.test.ts` に「JP 名 / EN 名 / id の一意性」テストを追加
- 英語特性名 66 件を公式和名へ変更、和名重複の英語エントリ 11 件を削除。`pokemon.json` 121 件の `abilities` 配列を書き換え。「ASCII 名が残らない」テストを追加
- メガ体重・特性、オノノクス／クリムガンのタイプ、体重 5 件を修正しピン留めテストを追加
- 反映漏れ防止: 和名化により `DamageCalculator` の文字列一致が新たに成立した特性（いろめがね・よびみず・どしょく 等）は既存テストで挙動確認済み

### 検証

- `npm run typecheck` / `npm run lint` / `npx vitest run --dir tests`（31 ファイル 522 件）/ `npm run build`

### 判断メモ

- Web 検索の要約は数値・帰属の誤りが混在するため（例: メガグソクムシャ体重 148 を「信頼度低」と評価していたが Showdown では正）、一次データは Showdown を正とし、Champions 独自要素（新特性名・効果）だけ公式 X で裏取りする方針にした
- 和名化した特性の計算実装（がんじょうあご等）は M-C の範囲外として見送り、別タスクとして記録

## 2026-09-10: V3.19.0 リリース後調整（バージョン据え置き）

### 依頼内容

1. 「きあいだめ」「じゅうでん」のトグルを、対応する技または特性「でんきにかえる」があるときだけ表示する
2. ルカリオのメガシンカ切替が「メガLUCARIO」「メガZ」と表示されるバグの修正と、他種の同種バグ調査

### 調査結果

- **トグル表示**: `PokemonPanel.tsx` は攻撃側なら無条件に両トグルを描画していた。状態フラグ自体は `pokemonStore.focusEnergyActive` / `chargeActive` で正常
- **メガ表記**: `MegaToggle.tsx` が複数形態のボタン名を `mega.key.split('-').pop()?.toUpperCase()` で生成していた。X/Y 形態（リザードン・ライチュウ・ミュウツー）は key 末尾が `x` / `y` のため偶然正しく、Reg.M-C で Z 形態が加わったアブソル・ガブリアス・ルカリオでは通常メガの key 末尾が種族名（`absol` / `garchomp` / `lucario`）になり「メガABSOL」等と表示されていた
- 他箇所の走査（`key.split` / `nameEn.replace` / `toUpperCase` / `mega.name` の描画箇所）では同種の問題なし。ダメージ進行のメガシンカイベントは日本語メガ名をそのまま表示

### 実施した修正

- `PokemonPanel.tsx`: `showFocusEnergyToggle = moves に「きあいだめ」`、`showChargeToggle = moves に「じゅうでん」 or effectiveAbility ∈ {でんきにかえる, ふうりょくでんき}`。条件を失ったとき `useEffect` で `focusEnergyActive` / `chargeActive` を false に戻し、非表示のまま補正が残らないようにした
- `MegaToggle.tsx`: `megaFormLabel(mega)` を export。日本語メガ名から「メガ」と種族名（`PokemonRepository.findById(basePokemonId).name`）を除いた残りを形態名とし、空なら「メガ」。X/Y 形態は従来どおり「メガX」「メガY」

### 検証

- `npm run typecheck` / `npm run lint` / `npx vitest run --dir tests`（34 ファイル 557 件、`tests/presentation/megaFormLabel.test.ts` 3 件追加＝通常メガ／X・Y・Z 形態／複数形態全種のラベルが `^メガ[XYZ]?$` に収まり同一種内で重複しない）
- main へ fast-forward マージし GitHub Pages デプロイ成功（Actions run #275 / #276）

### 判断メモ

- 「ふうりょくでんき」は依頼に無かったが、風技被弾で じゅうでん 状態になる特性のため表示条件に含めた
- ラベルを key 由来にしない方針に統一。今後 Z 以外の形態（例: 性別違い）を複数形態として追加する場合も、日本語メガ名の差分がそのままボタン名になる
- バージョンは 3.19.0 のまま据え置き

## 2026-09-11: Reg.M-C バランス調整（でんこうそうげきのパンチ化・威力上方修正）を反映

### 発覚内容

- V3.19.0 は M-C の追加データ（メガ4・ポケモン8・持ち物7・技14）を反映済みだったが、同時に実施された**既存技のバランス調整**が未反映だった（ユーザー報告: でんこうそうげきがパンチ技になっている等）。
- 攻略大百科・Game8・公式更新告知の3ソースで一致した変更点:
  - でんこうそうげき（Double Shock）: パンチ技に分類（本編では非パンチ。てつのこぶし／パンチグローブ対象）
  - スターアサルト 威力 150→170 / ねらいうち 80→85 / きりさく 70→80（解禁）
  - ねがいごと・ちからをすいとる PP 12→8 / ミルクのみ 対象選択可（変化技のため計算外）
  - ニョロトノ「はたく」、ブリジュラス「ミラーコート」「メタルバースト」没収（計算機スコープ外）

### 実施した修正

- `src/data/json/moves.json`: でんこうそうげき `flags.punch: true`、スターアサルト 170、ねらいうち 85、きりさく 80、ねがいごと pp 8。
- `src/data/filtered/moves-filtered.json`: Showdown 由来データ側の きりさく 80 / ねがいごと pp 8 を同期（再生成時の巻き戻り防止）。
- `scripts/filter-champions-data.ts`: `CHAMPIONS_MOVE_POWER_OVERRIDES` に `slash: 80` を追加し、新設 `CHAMPIONS_MOVE_PP_OVERRIDES { wish: 8 }` を PP 変換に適用。でんこうそうげき等の M-C 追加技は Showdown フィルタ外の手動エントリのため再生成の影響を受けない。
- `tests/data/data-integrity.test.ts`: M-C 調整値（パンチ属性・3技の威力・ねがいごと PP）を固定テスト化。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 34ファイル 558件全パス（+1件）
- `npm run build`
- ブラウザQA: パーモットのでんこうそうげきが特性 ちくでん→てつのこぶし で 76〜91 → 91〜109（×1.2）に上昇。威力チップは スターアサルト170 / ねらいうち85 / きりさく80 を表示。

### 判断メモ

- パンチ判定の計算ロジック（てつのこぶし・パンチグローブ）は既存のまま。データのフラグ修正のみで反映される。
- ちからをすいとる／ミルクのみは変化技で未収録のためデータ追加は行わない。
- バージョンは 3.19.0 据え置きの修正デプロイ。

## 2026-09-12: おはかまいりの威力選択肢を250まで拡張

### 発覚内容

- M-C で解禁されたパーモットの「さいきのいのり」により、復活した味方が再度倒れると「おはかまいり」の瀕死カウントが累積し、3vs3 でも威力200・250が発生しうるようになった（ユーザー報告）。
- 現データの `powerOptions` は `[50, 100, 150]` で、200以上を選択できなかった。

### 実施した修正

- `src/data/json/moves.json`: おはかまいり の `powerOptions` を `[50, 100, 150, 200, 250]` に拡張（基礎威力50は据え置き）。
- `tests/data/data-integrity.test.ts`: 基礎威力50と5段階の選択肢を固定テスト化。

### 検証

- `npm run typecheck` / `npm run lint`
- `npx vitest run --dir tests`: 34ファイル 559件全パス（+1件）
- `npm run build`
- ブラウザQA（イダイトウ vs カバルドン）: 技スロットに 50〜250 の5ボタン、250選択でスロットチップ・結果行バッジともに「威力250」、ダメージ 135〜160/183。

### 判断メモ

- 瀕死回数は対戦履歴依存のため、他の可変威力技と同じく手動選択方式を維持。
- 英語名が `Ohakamairi`（公式 `Last Respects`）のままだが計算に影響しないため未修正。
- バージョンは 3.19.0 据え置きの修正デプロイ。

### 追記（2026-09-12）: 上限を200に変更

- ユーザー判断により、シングルでは威力250が非現実的であること、および選択ボタンが2段に折り返して見づらいことから、`powerOptions` を `[50, 100, 150, 200]` に変更（250を撤去）。固定テストも同期。
- 検証: typecheck / lint / `npx vitest run --dir tests` 559件全パス / build。バージョン 3.19.0 据え置き。

## 2026-09-18: V3.19.1 だいちのはどうのフィールド対応

### 発覚内容

- 技「だいちのはどう」（Terrain Pulse）が `special: null` のノーマル特殊・威力50固定で登録されており、フィールド設定に一切反応していなかった（ユーザー報告）。

### 仕様（Gen 8+ / Showdown `terrainpulse`）

- フィールドがあり、かつ**使用者が接地**しているとき: 威力 50 → 100、タイプが エレキ=でんき／グラス=くさ／サイコ=エスパー／ミスト=フェアリー に変化。
- その後、通常のフィールド補正（でんき・くさ・エスパー ×1.3）が解決後タイプに対して乗る。ミストは補正なし。
- タイプ変化はスキン特性より先。フィールド内ではスキンの変換も ×1.2 も発生しない。フィールドなし／非接地ではノーマル威力50のままで、スキンは従来どおり適用。
- 接地判定: ひこうタイプ／ふゆう・うなぎのぼり／ふうせん所持 は非接地。じゅうりょく中、または くろいてっきゅう所持は接地扱い。

### 実施した修正

- `Move.ts`: `SpecialMoveTag` に `'terrain-pulse'` を追加。
- `MoveResolution.ts`: 入力に `terrain` / `attackerGrounded` を追加し、`isLevitateLikeAbility` / `resolveAttackerGrounded` / `resolveTerrainPulseType` / `isTerrainPulseActive` を新設。`resolveWeatherAwareMoveType` はスキン処理の前にフィールドタイプを返す。
- `MovePowerResolution.ts`: `BasePowerContext` に `terrain` / `attackerGrounded` を追加し、発動時 `(power ?? 50) × 2`。エンジンと UI 表示が同じ解決を共有（`DamageResult.basePower` にも反映）。
- `DamageCalculator.ts`: `resolveInputAttackerGrounded(input)` を `resolveMoveType` と `resolveInputBasePower` の両方へ供給。防御側のふゆう判定も `isLevitateLikeAbility` に集約（挙動不変）。スキン ×1.2 は `move.type === 'ノーマル'` 判定のため、フィールド内で二重に乗らないよう `terrainPulseActive` フラグで抑止。
- 呼び出し側: `CalculateMoveResultsUseCase`（半減実の事前判定）、`MoveSlots`（攻守方向を考慮した行動側の接地判定。ツールチップ「エレキフィールド → でんき・威力100」／非接地時「使用者が接地していないため変化なし」）、`DamageResultRow`（タイプバッジ）。`useBattleSequence` の被ダメはエンジン経由のため変更不要。
- データ: `moves.json` / `moves-filtered.json` の だいちのはどう を `special: "terrain-pulse"` に、`scripts/filter-champions-data.ts` の `SPECIAL_MOVE_MAP` に `terrainpulse` を追加（再生成に追従）。

### 検証

- `npm run typecheck` / `npm run build`。`npm run lint` はエラー0（警告1件は今回未変更の `MegaToggle.tsx` の既存 react-refresh 警告）。
- `npx vitest run --dir tests`: 35ファイル 592件全パス（+33件。新規 `TerrainPulse.test.ts`: 4フィールドそれぞれで「同タイプ・威力100の通常技と16乱数が完全一致」、フィールドなし＝ノーマル50、ひこう／ふゆう／ふうせんで不発、じゅうりょくで再発動、くろいてっきゅうで接地、フェアリースキンの両ケース、`basePower` 100/50、メガランチャー ×1.5）。
- ブラウザQA（サーナイト→カバルドン）: なし=ノーマル50（30〜36）／エレキ=でんき化でじめんに無効／グラス=くさ100（156〜184）／サイコ=エスパー100（117〜138）／ミスト=フェアリー100（90〜106）。

### 判断メモ

- 既存の一般フィールド補正（×1.3）は使用者の接地を見ていない（従来からの簡略化）。だいちのはどうは非接地ならノーマルのままで補正対象タイプにならないため矛盾は生じない。一般補正の接地対応は別タスク。
- バージョンを 3.19.1 に更新。3.19.0 以降に据え置きで入れた M-C バランス調整・おはかまいり拡張も CHANGELOG の 3.19.1 にまとめて記載。

## 2026-09-25: V3.19.2 持ち物・状態異常からの定数ダメージ自動導出

### 発覚内容

- 「いのちのたまダメージなどの定数ダメージが加算シナリオに正常に乗っていない」（ユーザー報告）。
- 調査: 常時効果として攻撃側の いのちのたま を与えれば両フックは正しく攻撃ごとに −1/10 を適用する（再現テストで確認）。問題は (1) 持ち物・状態異常から定数ダメージを導出する仕組みが無く全て手動追加だったこと、(2) カタログの対象トグル既定値が「防御側」で、手動追加した いのちのたま が防御側扱い（被ダメイベント時のみ発動）になり、与ダメだけの時系列では一度も乗らなかったこと。

### 実施した修正

- `src/domain/calculators/ImpliedPassiveEffects.ts`（新規）: `deriveImpliedPassiveEffects({ attacker, defender })` がパネル状態（持ち物・状態異常・特性・タイプ）からカタログ準拠の `PassiveEffect` を導出（id `implied:<side>:<presetKey>`、`origin: 'item' | 'status'`）。
  - いのちのたま → `lifeOrb`（攻撃ごと 1/10）/ たべのこし → `leftovers`（ターン末 1/16 回復）/ くろいヘドロ → どくタイプは `blackSludge`（1/16 回復）・それ以外は `blackSludgeDamage`（1/8 ダメージ、いずれも新規プリセット）/ やけど・どく・もうどく → `burn` / `poison` / `toxic` / ポイズンヒール＋どく系 → `poisonHeal`（回復に置換）/ マジックガード → ダメージ系のみ抑止（回復は有効。ゲーム準拠）/ まひ・ねむり・他の持ち物 → なし。
  - `mergePassiveEffects(manual, implied)`: 同じ `(presetKey, side)` の手動効果があれば自動分を落とす（二重計上防止）。
- `src/presentation/hooks/useEffectivePassiveEffects.ts`（新規）: 手動・自動・統合リストを返す。統合リストを `useBattleSequence` / `useAccumulatedDamage` / ゴースト行 / `AccumExportButton` / シミュレーション表示判定（`DamageSequenceSummary` は `useBattleSequence().showSequence` を参照）が共有。
- `PassiveEffect.origin?` を追加（任意のため保存データ非影響）。自動効果はストア・スナップショットに保存しない。
- 固定化: 自動効果は対象外（`PassiveEffectPinning` / `progressionStore.pin*` は手動効果のみ）。自動項目だけのゴースト行は「固定化」非表示、「すべて固定化」も手動のみ。
- 表示: ゴースト行・シミュレーション表・エクスポートに「（持ち物）」「（状態異常）」を付記。カタログでは該当プリセット行に「自動（持ち物）／自動（状態異常）」バッジ（回数ステッパー・削除なし）。くろいヘドロの行を定数ダメ／回復の両タブに追加し、たべのこし・どくの発生源表記を整理。

### 検証

- `npm run typecheck` / `npm run build`。`npm run lint` エラー0（警告1件は既存の `MegaToggle.tsx`）。
- `npx vitest run --dir tests`: 37ファイル 616件全パス（+24件: `ImpliedPassiveEffects.test.ts` 16件＝導出ルール・マジックガード・ポイズンヒール・くろいヘドロ分岐・重複排除・id 決定性／`impliedPassives.test.tsx` 8件＝攻撃側いのちのたま×2回で手動追加と同一の瀕死率、重複時の同一値、防御側やけどの累積加算、防御側いのちのたまは被ダメ後のみ、マジックガード抑止、固定化との整合、ゴースト行・カタログ表示）。
- ブラウザQA（ガブリアス いのちのたま → ガルーラ やけど、じしん加算）: 「T1攻撃後 いのちのたま（持ち物） 攻−18」「T1末 やけど（状態異常） 防−12」が自動表示。シミュレーションで攻撃側 183→165、防御側 75〜97→63〜85、総合累積は 110〜132＋12＝122〜144。

### 判断メモ

- 未対応: ちからずくによる いのちのたま反動無効化、たいねつのやけど半減、メガシンカイベント前後での持ち物・特性差（ライブ値を使用）。
- 部分固定化時に自動効果のターン末項目が固定化行の後ろへ回る既知制限は従来と同型。
- バージョンを 3.19.2 に更新。
---

## 2026-09-26: V3.19.3 常時効果の「即時」挿入

### 発覚内容

- ユーザー提案: 「開始時」「毎ターン末」「攻撃時」に加えて「即時挿入」を用意し、定数ダメージ／回復を無条件で総合累積に加算できるようにしたい。防御側が持つ いのちのたま は被ダメイベント（防御側の攻撃処理）を追加しないと乗らず不便。
- 原因: 防御側 `perAttack` は `incoming` 直後にのみ展開される（`PassiveEffectExpansion.ts`）。逃げ道の「＋防御側ダメ」は量の手計算が必要で、回復タブ「単発」の「＋末尾に追加」に相当する入口が定数ダメ側・カタログ全行に無かった。

### 実施した修正

- 方針: `PassiveTiming` に 4 つ目の値は足さず、「効果 1 回分を時系列末尾へ手動イベントとして実体化」する。展開・固定化・等価性テストは無変更。
- `passiveCatalogUtils.passiveToManualEvent`（新規）: kind × side → `attackerConst` / `defenderConst` / `attackerRecover` / `defenderRecover` / `leechSeed{direction}` の `source: 'manual'` 変換を一元化。
- `PassiveEffectRow.onInsertNow?`: 「即時」ボタン（`data-testid=${testId}-now`、通常行のステッパー横と「自動（持ち物）」行の両方）。`PassiveCatalog.insertNow` が `resolveForSide` で対象側の実量を解決し `addEventAfter(null, …)`、ラベル `${short}（即時）`。もうどく（`amount.type === 'toxic'`）は非対象。
- `PassiveGhostRow.onInsertNow?` ＋ `DamageProgressionPanel.insertNowHandler(items)`: ゴースト行の全項目を 1 回分ずつ末尾へ追加（`autoItemName(item)（即時）`）。常時効果自体は残す。

### 検証

- `npx vitest run --dir tests`: 37 ファイル 622 件全パス（+6: 即時挿入 describe＝いのちのたま 防御側 18 ×2 回、攻撃側切替で 17、自動行でも挿入可、もうどく行にボタンなし、たべのこし 回復 11 ／ ゴースト行 即時＝すなあらし 11 追加で常時効果は不変）。`npm run typecheck` / `npm run build` OK、lint 警告 1 件は既存。
- ブラウザ QA（ガブリアス じしん → ガルーラ いのちのたま）: 定数ダメタブの いのちのたま 行が「自動（持ち物） 即時」表示、即時クリックで時系列に「いのちのたま（即時）」（20）が追加され、総合累積 85〜102 → 105〜122。

### 判断メモ

- 「即時」は時系列の現在末尾への挿入。後から加算した攻撃はその後ろに並ぶ（↑↓で移動可）。ツールチップに明記。
- 手動 const 行は既存仕様どおり `hasSequenceImpact` を true にするため攻守シミュレーション表も表示される（攻撃側 HP は不変）。事前の議論で「表示されない」と説明したのは誤りで、実装は既存挙動に合わせた。
- バージョンを 3.19.3 に更新。
---

## 2026-09-26: メガフラエッテ（えいえんのはな）の体重が反映されない

### 発覚内容

- ユーザー報告: フラエッテ(えいえんのはな) のメガシンカで体重が正常に反映されない。
- 調査: `pokemon-mega.json` の `mega-floette-eternal` が `weight: 0.9`（ベースと同値）で、メガ時の体重切替（`pokemonStore.setMega` は `mega.weight` を採用）は正しく動いていた。データ側の誤りで、Showdown `floettemega` は 100.8kg。

### 実施した修正

- `pokemon-mega.json`: `mega-floette-eternal` の `weight` を 0.9 → 100.8。けたぐり／くさむすび 威力 20 → 100、ヘビーボンバーの体重比にも影響。
- Showdown pokedex（`play.pokemonshowdown.com/data/pokedex.json`）と `pokemon-mega.json` 全 88 件を nameEn から導出したキーで突合し、体重・種族値のズレはこの 1 件のみであることを確認。
- `tests/data/data-integrity.test.ts` に `mega-floette-eternal` の体重 100.8 をピン留め。

### 検証

- `npx vitest run --dir tests`: 622 件全パス。`npm run build` OK。
- 本番: 防御側 メガフラエッテ に対する けたぐり の威力表示で確認。

### 判断メモ

- バージョンは据え置き（3.19.3）。CHANGELOG は Unreleased に記載。
---

## 2026-09-27: ヘビーボンバーの威力がメガフラエッテ相手に 120 と表示される（保存済みタブの陳腐化）

### 発覚内容

- ユーザー報告: ヒスイヌメルゴン（334.1kg）のヘビーボンバー → メガフラエッテ（100.8kg）で、技スロット・結果行とも威力120（本来は比 3.3 → 80）。
- 調査: 現行コード・本番バンドルとも `heavy-slam` は 5 段階すべてを返し、新規状態の再現では 威力80（102〜122）。`useSessionStore`（`pcma-session-v1`）がタブごとに `PokemonSnapshot` を体重ごと永続化しており、前日のメガフラエッテ体重修正（0.9 → 100.8）より前に保存されたタブを復元すると 0.9 のまま → 334.1/0.9 で 120。`onRehydrateStorage` → `restoreState` と `pokemonTabsStore.switchTab` が保存値をそのまま `setState` していた。

### 実施した修正

- `src/presentation/store/resolveDerivedFields.ts`（新規）: `buildLibraryStore` の private `resolveDerivedFields` を移設し `keepFormBaseStats` オプションを追加。`refreshDerivedFields(s)` はメガ解決成功時は派生値（`effectiveAbility = mega.ability` 含む）を適用、保存メガキーが解決できない場合は非メガへフォールバック、元から非メガなら `effectiveAbility` を上書きしない。`pokemonId` 不明なら元のまま。
- `sessionSnapshot.restoreState` / `restorePokemonTabs`、`pokemonTabsStore.switchTab / closeTab` で適用。`buildLibraryStore` は移設先を import（挙動不変）。

### 検証

- `npx vitest run --dir tests`: 628 件全パス（+6）。typecheck / build OK、lint 警告 1 件は既存。
- ブラウザ QA（開発サーバー）: localStorage の防御側スナップショットを weight 0.9 に書き換えてリロード → 復元後 100.8 に自己修復され、ヘビーボンバー 威力80。

### 判断メモ

- 復元時の再解決はデータ更新に対する恒久策。永続化フォーマットは変えない（migrate 不要）。
- ユーザー環境では、更新後のリロードで保存済みタブが自動修復される。バージョン据え置き（3.19.3）。
---

## 2026-10-04: せいなるつるぎの防御ランク無視が未実装

### 発覚内容

- ユーザー報告: せいなるつるぎの「相手のランク補正無効化」が反映されていない。
- 調査: `moves.json` の せいなるつるぎ・ＤＤラリアット は `special: null` の通常技扱いで、防御側ランクを無視する経路が無かった（攻撃側 てんねん のみ `CalculateDamageUseCase` で対応済み）。なしくずし は未収録。

### 実施した修正

- `Move.ts` / `schemas/types.ts`: `ignoreDefenseStages?: boolean` を追加。`moves.json` の せいなるつるぎ・ＤＤラリアット に付与。
- `CalculateDamageUseCase`: `baseDefenderRanks` の条件を「攻撃側 てんねん または `move.ignoreDefenseStages`」に拡張（def / spd を 0 として実数値を再計算）。上昇・低下とも無視、急所時も B±0 基準。
- `DamageResultRow`: 該当技に「防御ランク無視」バッジ（ツールチップ付き）。

### 検証

- `npx vitest run --dir tests`: 634 件全パス（+6: フラグのデータピン、B+2 / B+6 / B-2 / 急所で B±0 と同一ロール、ＤＤラリアット、対照のインファイトは B+2 で減少）。typecheck / build OK、lint 警告 1 件は既存。

### 判断メモ

- 回避ランク無視はダメージ計算外のため対象外。命中率表示にも影響しない。
- バージョン据え置き（3.19.3）。CHANGELOG は Unreleased に記載。
---

## 2026-10-04: V3.19.4 もらいびの発動要件が未定義

### 発覚内容

- ユーザー報告: 特性「もらいび」の発動要件が定義されていない。
- 調査: 防御側のほのお無効（`TYPE_IMMUNITY_ABILITIES`）のみ実装。`ACTIVATABLE_ABILITIES` に無いため「特性条件」トグルが出ず、発動後の ほのお技 1.5 倍をエンジンも処理していなかった。

### 実施した修正

- `PokemonPanel.ACTIVATABLE_ABILITIES` に `'もらいび': 'ほのお技を受けた後'` を追加（初期値 OFF）。
- `DamageCalculator.resolveAtk`: `attackerAbilityActivated` かつ もらいび かつ ほのお技で攻撃実数値 ×1.5（もうか等と同じ枠。Showdown も atk/spa 補正）。

### 検証

- `npx vitest run --dir tests`: 638 件全パス（+4: 発動時 1.5 倍、未発動、ほのお以外、防御側無効はトグル非依存）。typecheck / build OK、lint 警告 1 件は既存。
- ブラウザ QA: 攻撃側 もらいび でトグル表示、ON でほのお技のダメージが約 1.5 倍。

### 判断メモ

- 技タイプは もうか と同じく `move.type` で判定（ウェザーボール等のタイプ変化後は対象外＝既存のピンチ特性と同じ制限）。
- バージョンを 3.19.4 に更新。Unreleased だった せいなるつるぎ・メガフラエッテ体重・セッション復元の修正を同リリースに繰り入れ。
---

## 2026-10-05: V3.19.5 技「ぶちかまし」未収録

### 発覚内容

- ユーザー報告: 技「ぶちかまし」が無い。`moves.json` に Headlong Rush が未収録だった。

### 実施した修正

- `moves.json`: ぶちかまし を追加（じめん／物理／威力 120／命中 100／PP 8、接触・パンチ、`selfStatDrops` で B −1・D −1）。値は Showdown `headlongrush` と突合（PP 5 は Champions の 4 段階換算で 8）。
- `ja.json` に `headlong rush`、`data-integrity.test.ts` にピン留めテストを追加。

### 検証

- `npx vitest run --dir tests`: 639 件全パス（+1）。typecheck / build OK、lint 警告 1 件は既存。
- 本番: 技検索で ぶちかまし を選択し、威力 120・ランク低下ボタンの表示を確認。

### 判断メモ

- バージョンを 3.19.5 に更新。

## 2026-11-30: Reg.M-D 準備中に見つけたデータ不備

### 発覚内容

- 12/2 の命中調整（こおりのいぶき 90 → 100）を反映する際、こおりのいぶき に `alwaysCrit` が無く、通常技として計算されていた。確定急所技を洗い直すと すいりゅうれんだ も同様だった（`alwaysCrit` 付きは やまあらし・トリックフラワー のみ）
- いわなだれ の命中 90 を前提にしたテスト 2 件（`GlaiveRush.test.ts` / `glaiveRush.test.tsx`）が命中調整で失敗した

### 実施した修正

- `moves.json`: こおりのいぶき・すいりゅうれんだ に `alwaysCrit: true`
- テストは命中率を技データから読む形に変更（「命中 100 未満の技でも きょけんとつげき状態なら命中表示が消える」という意図は維持）

### 判断メモ

- pokemon.json / pokemon-mega.json の Showdown 全件クロスチェックは差分 2 件（ザシアン／ザマゼンタ、意図的）のみで、前回以降の追加分に誤りはなかった
- 数値をテストに直書きすると公式の調整で壊れるため、データ依存の期待値はリポジトリから読む

## 2026-12-02: Reg.M-D 対応（V4.0.0）の全件突合で見つかった不備

### 計算式

- **二重半減の丸め**: タイプ相性を `pokeRound(d × 0.25)` で一括適用していたため、端数 .75 の乱数で 1 大きく出ていた（Showdown は半減ごとに切り捨て）。`applyTypeEffectiveness` に置き換え
- **いのちのたま・たつじんのおび**: `Math.floor(d × 1.3)` / `Math.floor(d × 1.2)` だった。正しくは 5324/4096・4915/4096 の五捨五超入（`applyModifier4096`）。いのちのたま は 1 小さく出る乱数があった
- **メガソーラー**: 防御側が持っていても晴れ扱いにしていた。Showdown は持ち主が技を使っている間だけ（`battle.activePokemon`）
- **スキン特性 × ウェザーボール**: タイプは変わらないのに ×1.2 だけ乗っていた
- 威力段階の補正を乱数後に掛けている構造（±1）は、同日の「補正段階の再構成」で解消（下記）

### データ

- PP: 基礎 PP 10 の技を 16 としていた約 70 件（旧生成スクリプトの換算ミス。正しくは 12）。だいふんげき（V3.21.5 で 16 として追加）も 12 に修正
- 威力: ラスターパージ・ミストボール 70（第 8 世代以前の値）→ 95
- ゆきなだれ の優先度 0、クロスチョップ・ゴッドバード・きりさく の高急所漏れ、ワイルドボルト の反動 1/3、ねむる がノーマルタイプ
- フラグ: サイコキネシス・サイコショック・アシストパワー に pulse（メガランチャー が誤適用）、スケイルショット・みずしゅりけん に slice（きれあじ が誤適用）、エナジーボール・ジャイロボール の bullet 漏れ（ぼうだん で無効にならなかった）、スケイルショット・トリックフラワー・3ぼんのや に contact、むしくい に bite
- 特性名: みえないこぶし（正: ふかしのこぶし）、サージサーファー（正: サーフテール）、いかりのツボ／いかりのつぼ の二重登録、バクーダの特性重複
- 英名が独自表記の技 4 件・特性 5 件（Showdown との機械突合で「未収録」と誤検出される原因になっていた）

### 判断メモ

- 監査エージェントの「未収録」報告は、英名の正規化ミスによる誤検出を含む。和名でも引き直してから適用する
- サブエージェントをワークツリー分離で起動すると main 基点になることがある。開発ブランチの先頭に載せ替えさせてから統合する
- Champions の PP は Showdown の `calculatePP`（(基礎PP/5+1)×4）が根拠。攻略サイトの例（インファイト 8・ばくおんぱ 12・すてみタックル 16）とも一致

## 2026-12-02: 補正段階の再構成（@smogon/calc 突合）で見つかった不備

- **もふもふ × 接触技**: 接触半減を「防御実数値 ×0.5」で実装していたため、ダメージが半分ではなく約 2 倍になっていた（インファイト 288〜340 → 正 72〜85）。最終補正 2048 に修正
- **かたやぶり系の貫通漏れ**: マルチスケイル・フィルター・ハードロック・もふもふ・あついしぼう・たいねつ・すいほう・かんそうはだ・ふしぎなうろこ が無視されていなかった
- **ピンチ特性・もらいび**: `move.type` で判定していたため、はれ中の ウェザーボール（ほのお化）に乗らなかった
- **テクニシャン**: 素の `move.power` で判定していたため、天候で威力 100 になった ウェザーボール にも乗っていた
- **メトロノーム（持ち物）**: 威力に掛けていた（正しくは最終補正）
- **フィールド補正の段階**: V3.1.5 で pkdx に合わせて「乱数前の基礎ダメージ」に置いたが、Showdown / @smogon/calc はともに威力段階。pkdx のゴールデン値は 1 件更新（51..60 → 50..59）

### 判断メモ

- 外部エンジンを 1 つだけ根拠にすると、その実装固有の差を取り込む。Showdown のソースと @smogon/calc の 2 つが一致する方を採用した
- 補正を足すときは `smogonCrossCheck.test.ts` の表に 1 行足す。段階や丸めを間違えるとここで落ちる

## 2026-12-23: スケイルショット等の変動連続技の撃破率（v5.0.1）

### 依頼内容・再現条件

- ガブリアス同士のスケイルショットで4発時・2〜5発の加重撃破率が矛盾するとの報告。全変動連続技の同様の問題を調査。
- 攻撃側: H2=185、A32=182、B0=115、C0=110(1.1)、D0=105、S32=169(1.1)、さめはだ、持ち物なし。
- 防御側: H0=183、A31=199(1.1)、B3=118、C0=110(1.1)、D0=105、S32=154、すながくれ、持ち物なし。
- 1発44〜54、16乱数 [44×4, 48×6, 50×5, 54×1]、命中90%、急所率1/24。

### 調査結果・原因

- 4発の KO は 62464/65536 = 95.3125%、2・3発は0%、5発は100%。4発の個別計算は正しかった。
- 旧実装は 1/3, 1/3, 1/6, 1/6 の分布。[Showdown の hitStepMoveHitLoop](https://github.com/smogon/pokemon-showdown/blob/master/sim/battle-actions.ts#L873) は Gen5 以降 7/20, 7/20, 3/20, 3/20、Gen1〜4 は 3/8, 3/8, 1/8, 1/8。
- 旧累積32.5520833%、旧パネル29.296875%（命中率0.9を掛けた偶然の一致）。新標準分布の命中時KOは29.296875%。
- 急所乱数 [66,68,68,68,72,72,72,72,74,74,74,74,78,78,78,80] を1/24で発ごとに混合し、各発384等確率事象を畳み込むと新加重KOは335115937/1132462080 = 29.5918020496%。
- 旧期待ダメは端点平均49×19/6×0.9 = 139.65（表示139.6）。実際の乱数平均は48、平均ヒット数3.1。修正後は通常148.8、命中込み133.92、急所込み152.0291667、命中・急所込み136.82625。

### 実施した修正

- `KoProbabilityCalc` の共通分布・各発の乱数平均を修正。スキルリンク（5発確定）・いかさまダイス（4/5発各50%）を含め、技行・パネル・ヘッダー・加算ペイロード・被ダメ側 incomingRolls は共通の分布を参照し、expandAttackEvent / BattleSequenceCalc に伝達する。
- セッション復元の restoreState → migrateProgressionSnapshot で旧標準分布だけを置換。共有URLの encodeToUrl/decodeFromUrl は攻守の設定と場の状態のみを扱い、進行イベント・variableHitDist を保持しないため移行不要。
- パネルの KO は命中時に統一し、期待ダメに命中率を掛ける表記を維持。技行の期待値もヒット数・各発の急所を反映し、通常技も全乱数平均に変更。
- 技行（ばけのかわ非発動）は1発分のダメージ幅と「加重KO 29.3%」を表示。急所トグル、特殊分布、モバイルヘッダーにも共有サマリを反映。

### 判断メモ

- 12種類の variable 技は同じ計算経路。ばけのかわ、マルチスケイル、くだけるよろい、じきゅうりょくは初撃/後続のロールを区別して加重する。固定連続技は独立した回数処理を使用。
- トリプルアクセル、トリプルキック、ネズミざんの発ごとの命中判定は既存仕様の範囲外で今回の対象外。
- 期待ダメは選ばれた回数の全弾の潜在ダメージ（HP上限で切らない）。撃破率は命中前提。

### 検証結果

- typecheck、lint、build 成功。vitest 全77ファイル・1,660件合格。

## 2026-12-24: エレキボールがカビゴンに「効果がない」と表示される問題（v5.0.2）

### 原因と監査結果

- レジエレキのエレキボールとヒートスタンプは `moves.json` で power・special がともに null。基本威力が 0 になり、計算が全ロール 0 で終了して結果行の「効果がない」分岐に入っていた。カビゴンの特性は無関係。
- ジャイロボールの式には最後の +1 がなく、同速で威力25になっていた。すばやさはランク補正まで、体重は種族の値だけを参照していた。
- power が null の攻撃技19件を確認。上記2技以外の17技は今回の対象外。固定ダメージ技・反撃技等は未対応（既存仕様）。これらは引き続き威力0で「効果がない」と表示される場合がある。
  - 固定・HP依存など　いかりのまえば、いのちがけ（既存の reversal タグあり）、がむしゃら、ちきゅうなげ、ナイトヘッド
  - 反撃　カウンター、ほうふく、ミラーコート、メタルバースト
  - 一撃必殺　じわれ、ぜったいれいど、つのドリル、ハサミギロチン
  - その他　なげつける、はきだす、ふくろだたき、プレゼント

### 修正内容

- エレキボールは自分/相手の実効S比で威力40・60・80・120・150、ジャイロボールは min(150, floor(25×相手S/自分S)+1)。分母0ではそれぞれ40・1。
- ランク適用後に特性・持ち物を4096分率で連結し、五捨五超入の後にはやあし以外のまひを適用。こだいかっせい・クォークチャージの発動とランク補正前の最高実数値判定を攻防計算と共有。
- 場の天候を参照し、メガソーラーによる技限定の晴れは除外。エアロック・ノーてんきによる天候無効は既存エンジンに未実装。かるわざ・スロースタートは発動トグルがなく、おいかぜは場に未実装のため対象外。
- ヒートスタンプはヘビーボンバーと体重比判定を共有。けたぐり・くさむすびを含む4技でヘヴィメタル・ライトメタルを反映（hg単位で切り捨て、最低1 hg）。@smogon/calc の Gen9・Champions に合わせ、かたやぶり系は相手の体重特性を無視。
- 技スロットと計算で実効値を共有。防御側パネルでは攻守を反転。検索候補は「威力可変」、結果行は既存の special 判定で威力バッジを表示。

### 検証結果

- レジエレキ（トランジスタ、無振り・性格補正なし）→ カビゴン（同条件）のエレキボールは、めんえき・あついしぼう・くいしんぼうのいずれも基本威力150、102〜121。じめん・ちくでんでは「効果がない」を維持。
- @smogon/calc Gen9 との比較に6技・10条件×3配分を追加。全30ケースで16ロール完全一致。
- typecheck、lint（エラー・警告0）、build 成功。vitest 全78ファイル・1,730件合格。

## 2026-12-24: 威力未設定の残り17技とすばやさ条件（v5.0.2 追記）

### 原因と修正内容

- 前項で対象外とした17技に対応。威力0とタイプ無効が同じ表示になり、いのちがけだけは誤ってきしかいせいの威力を使っていた。無効・失敗・入力待ち・一撃必殺・固定等の判定を結果行とコピーで共有する。
- ちきゅうなげ・ナイトヘッドは50。いかりのまえばは相手HPの半分を切り捨てて最低1。がむしゃらは相手HPから自分HPを引き、差が正のときだけ成功。いのちがけは自分HP分を与えてひんし。身代わりに当たってもひんしになり、同時撃破なら両者瀕死に入る。
- カウンターは物理、ミラーコートは特殊の2倍。メタルバースト・ほうふくは両分類の1.5倍を切り捨て、最低1。ほうふくにゴーストの追加無効は設けない。無効判定は既存の相性処理を使い、きもったま・接地・かたやぶり系を反映する。
- じわれ・つのドリル・ハサミギロチン・ぜったいれいどは現在HP分。命中率は依頼の固定値を優先して30%、こおり以外が使うぜったいれいどは20%。がんじょうと、ぜったいれいどに対するこおりの無効を追加。上記13技はおやこあい・急所・壁・きょけんとつげきのダメージ倍率等を適用しない。
- なげつけるは全160項目に flingPower を収録。[Showdown の持ち物データ](https://github.com/smogon/pokemon-showdown/blob/master/data/items.ts) の fling.basePower と @smogon/calc の getFlingPower（Gen9）を照合。後者だけで威力が得られないパンチグローブ等14件を補完。なし・メガストーン・ジュエルは null。投げた後の持ち物の自動変更は行わない。
- はきだすは100/200/300、プレゼントは40/80/120を選択。先頭を既定とし、回復は注記のみ。ふくろだたきは使用者と入力済みの味方最大5匹の各威力を 5 + floor(こうげき種族値/10) で計算し、既存の段階威力型へ渡す。参加できる味方は手動で指定する。
- かるわざは既定OFF、スロースタートは既定ONで解除は手動。かるわざ中も持ち物を残した場合は設計どおり持ち物補正を併用し、注意書きを表示。おいかぜは両側で独立。すばやさ補正は4096分率で連結後に丸める。スロースタートの攻撃半減は自分のこうげきを参照する物理技のみ。

### 進行と保存の判断

- 単発のHPは枠の入力、開始HP、最大HPの順で決定。加算後は両者の時点HPで計算する。ルール技があるときは表示の有無にかかわらず useBattleSequence を実行し、累積側でも同じ結果を再利用する。従来の時系列は既存の経路を維持。
- 自動反射では反対側の直近の攻撃の最終使用・最終ヒットが本体へ与えたダメージを同時分布のキーに保存。回復を挟んでも乱数の対応を保つ。参照がない場合の追加桁の基数は1。与ダメの自動反射は参照元の被ダメからターンを開始する。手動上書きは両方向で可能。
- 一撃必殺のみ命中と外れに毎回分岐し、それ以外の進行は従来どおり命中前提。複数回のHP依存技は各使用の幅を順に表示。耐久調整パネルはv3.12で削除済みのため、新設せず現存する表示と出力を更新した。
- 技入力はセッション・個体タブで深く複製し、個体登録では初期化。旧タブで未設定の入力は空欄、おいかぜはOFF、既存の特性発動状態は維持。旧版の加算済み与ダメにはルールを遡及適用しない。旧いのちがけは加算し直すと新計算になる。

### 検証結果

- typecheck、lint（エラー・警告0）、build 成功。vitest 全80ファイル・1,804件合格。@smogon/calc Gen9との追加比較10件は固定値または全16ロール一致。はきだす・プレゼントは選択威力を比較側にも指定した。
- 与ダメ・被ダメの自動反射、分類違い、手動切替、ターン末、身代わり、両者瀕死、じわれ2回の撃破率51%、両フックの一致を確認。Chromeの375px幅でライトの技入力・ダークの結果行を目視確認。

## 2026-12-25: ワイドフォースのサイコフィールド下の威力上昇が適用されない問題（v5.0.3）

### 原因

- `moves.json` のワイドフォースは `power: 80`・`special: null` で、サイコフィールド下かつ使用者が接地しているときの威力 1.5 倍を処理する箇所がなかった。
- サイコフィールドのエスパー技 ×1.3（5325/4096）は `damage/power.ts` で適用されていたため、サイコフィールド下でも威力 80 のまま ×1.3 だけが乗り、ダメージが本来より低く出ていた。

### 修正内容

- @smogon/calc（Champions）の `calculateBPModsChampions` では、ワイドフォースの ×1.5 は基本威力の書き換えではなく威力段階（onBasePower）の `bpMods.push(6144)` で、サイコフィールドの 5325 などと連結して 1 回だけ丸められる。本修正も同じ段階・同じ 4096 分率で適用した（`MovePowerResolution.terrainWeatherBasePowerMod` → `damage/power.ts` の `collectBasePowerMods`）。基本威力を 120 に書き換える方式だと、他の威力補正と重なったときに丸めが 1 ずれる組合せがある（例: サイコフィールド＋かんそうはだ相手＋ものしりメガネ）。
- 条件はサイコフィールドかつ使用者の接地。接地判定は既存の `resolveAttackerGrounded`（ひこう・ふゆう系・ふうせんで非接地、じゅうりょく・くろいてっきゅうで接地）を使う。防御側の接地は関係しない。
- 表示威力（結果行の威力バッジ `result.basePower`、技スロットの威力チップ）は @smogon/calc の `desc.moveBP` と同じく倍率反映後の値（80 → 120）を出す。計算本体は基本威力 80 のまま威力段階で ×1.5 する。
- 被ダメ側（防御側パネルの技）は攻守を入れ替えて同じ計算を通るため、同様に反映される。技スロットは防御側パネルでは防御側を「撃つ側」として接地を判定する。
- 本アプリはシングルバトル専用で、ダブルバトル／複数対象の設定はない。ワイドフォースのサイコフィールド下での対象拡大（全体化）と複数対象の 0.75 倍は対象外。

### 照合例（Lv50・双方ミュウ相当、種族値オール100・SP0・性格補正なし）

| 条件 | 修正前 | 修正後 | @smogon/calc |
|---|---|---|---|
| ワイドフォース・フィールドなし | 31〜37（威力80） | 31〜37（威力80） | 31〜37 |
| ワイドフォース・サイコフィールド | 39〜47（威力80） | 59〜70（威力120） | 59〜70（120 BP, Psychic Terrain） |
| 同・使用者ひこう / ふゆう / ふうせん | 31〜37 | 31〜37（威力80） | 31〜37 |
| 同・使用者ひこう＋じゅうりょく | 39〜47 | 59〜70（威力120） | 59〜70 |
| 同・使用者ふゆう＋くろいてっきゅう | 39〜47 | 59〜70（威力120） | 59〜70 |

### 横展開チェック

| 技 | 仕様 | 結果 |
|---|---|---|
| ライジングボルト | エレキフィールド中かつ受ける側が接地で基本威力 2 倍（70 → 140） | 自動適用がなく、威力選択（70/140）の手動指定だけだった。自動適用を追加。威力選択ボタンは廃止し、保存済みの選択値よりも場の条件を優先する。受ける側の接地は うちおとす・じゅうりょく・くろいてっきゅう、かたやぶり系による ふゆう 無視を含む |
| ミストバースト | ミストフィールド中かつ使用者が接地で ×1.5（6144、威力段階） | 未適用だったため追加（表示威力 100 → 150） |
| サイコブレイド | エレキフィールドで ×1.5（接地不問） | `moves.json` に存在しないため対象外 |
| だいちのはどう | フィールド中かつ使用者接地で威力 2 倍＋タイプ変化 | 問題なし（@smogon/calc と一致） |
| アイアンローラー | フィールドがないと失敗 | フィールドなしでもダメージが出ていた。タイプ無効でない場合は「失敗（フィールドがない）」を返すように修正 |
| ソーラービーム / ソーラーブレード | あめ・すなあらし・ゆきで威力段階 ×0.5（2048）。メガソーラーは半減しない | 半減が未適用だったため追加（表示威力 120 → 60、125 → 62.5） |
| ウェザーボール | 天候で威力 2 倍＋タイプ変化 | 問題なし |
| ハイドロスチーム | 晴れで威力 1.5 倍 | `moves.json` に存在しないため対象外 |
| Gのちから | じゅうりょく中 ×1.5 | 問題なし（既存の `grav-apple` 処理） |
| ポルターガイスト | 相手が持ち物なしだと失敗 | 持ち物なしでもダメージが出る。フィールド・天候依存ではないため今回は未修正（既知の課題として記録） |

### 検証

- `tests/domain/terrainWeatherPower.test.ts`: @smogon/calc（Champions）との全 16 ロール比較と表示威力の確認。
- `tests/presentation/terrainWeatherPower.test.tsx`: 技スロット・結果行の威力バッジ、被ダメ側、アイアンローラーの失敗表示。
- typecheck、lint（エラー 0・警告 0）、build 成功。vitest 全 82 ファイル・1,863 件合格。

## 2027-01-01 Pokémon Showdown 056e823 差分台帳への対応（v5.0.4）

COAT V15.0 の差分台帳、監査レポート、詳細 JSON を確認。台帳の v5.0.3 と作業開始時のコミット `8ea9da3` は同一ツリー。Showdown の固定版と `@smogon/calc` 0.12.0 の Champions データを照合した。実機値は台帳・今回の検証ともに未確認。

### 修正した項目（17件）

| 項目 | 修正前 | 修正後 | 根拠 |
|---|---|---|---|
| メガカメックス ID | `blastoiseemega` | `blastoisemega` | Showdown の `Blastoise-Mega` |
| メガクチート ID | `mawilmega` | `mawilemega` | 同 `Mawile-Mega` |
| メガジュペッタ ID | `bannettemega` | `banettemega` | 同 `Banette-Mega` |
| メガアブソル ID | `absomega` | `absolmega` | 同 `Absol-Mega` |
| メガエルレイド ID | `gallagemega` | `gallademega` | 同 `Gallade-Mega` |
| メガガブリアス ID | `garamphmega` | `garchompmega` | 同 `Garchomp-Mega` |
| メガユキノオー ID | `abosnosmega` | `abomasnowmega` | 同 `Abomasnow-Mega` |
| メガメガニウム ID | `meganiumega` | `meganiummega` | 同 `Meganium-Mega` |
| メガニャオニクス（オス）ID | `meowsticmega` | `meowsticmmega` | Showdown Pokédex と `@smogon/calc` Champions の正規 ID。旧 ID は Showdown の別名 |
| メガニャオニクス（オス）名 | `Meowstic-Mega` | `Meowstic-M-Mega` | 同レコードの正規名。計算機の `mega-meowstic-m` に対応 |
| 通常ザシアンのタイプ | フェアリー・はがね | フェアリー | Showdown と `@smogon/calc` Gen 9 が一致。Champions Dex では両形態とも `Past` |
| ドラゴンハンマーの威力 | 90 | 100 | Showdown は `Past` の技に Champions mod で威力100を明示し、`@smogon/calc` Champions も100。D19 は69〜82 HPから76〜91 HPとなり、全16ロールが一致 |
| こんげんのはどうの最大PP | 8 | 12 | Champions の換算で基礎PP 10 → 12 |
| サイコブレイクの最大PP | 16 | 12 | 同 10 → 12 |
| タキオンカッターの最大PP | 16 | 12 | 同 10 → 12 |
| プリズムレーザーの最大PP | 8 | 12 | 同 10 → 12 |
| りゅうのいぶきの最大PP | 16 | 20 | 同 20 → 20 |

Showdown の Champions mod は5技の基礎PPを本編データから継承する。`isNonstandard: "Past"` は BSS Reg M-D の `Obtainable` による使用可否に関わる。基礎PPの上限20と `calculatePP` の `(基礎PP / 5 + 1) × 4` はこのフラグに依存しない。V4.0.0 の5件は換算が未対応だった。収録PPはメタデータで、アプリのダメージ、技の表示、進行計算は参照しない。

- ザシアン（けんのおう）は v5.0.3 時点で未収録だったため、手動選択できる計算用フォルムとして追加。タイプは Showdown と `@smogon/calc` Gen 9 で一致するフェアリー・はがね。ID `10188` は既存フォルムと同じく [PokeAPI の形態ID](https://github.com/PokeAPI/pokeapi/blob/master/data/v2/csv/pokemon.csv) を使用。
- `champions-roster.ts` は本番の検索・フィルタから参照されていない。既存の利用箇所は `scripts/add-missing-pokemon.ts` の重複判定と追記で、配列構造と通常種 ID を維持した。`filter-champions-data.ts` は独自の種リスト、`check-regulation-roster.mjs` は入力名簿と JSON を使う。

### 据え置いた項目とその理由（2件）

| 項目 | 維持した値・扱い | 根拠 |
|---|---|---|
| 通常ゲッコウガのきずなへんげ | げきりゅう・へんげんじざい。きずなへんげは既存の専用フォルム（ID `10116`）で選ぶ | Showdown は通常種の `S` 枠に記載し、登録検査では `greninjabond` に解決する。BSS Reg M-D の個体検査で両表記の受理を確認。既存の `battle-bond` タグと発動トグルが A・C・S +1 を処理する |
| 通常イワンコのマイペース | するどいめ・やるき・ふくつのこころ | Showdown の `S` 枠は登録検査で `rockruffdusk` に解決され、両フォルムとも `Past`。通常種の候補に加えると専用フォルムとの区別が消える |

計算機には `Rockruff-Dusk` が未収録のため、現在マイペースのイワンコは選べない。マイペース自体は `Own Tempo`（`calcTag: none`）として収録済みで、ダメージ計算への直接効果はない。

### 検証

- Showdown の固定 Dex に対してメガ ID 全48件、`SHOWDOWN_MEGA_KEYS` 全599件の正規性を照合。CI は同梱データと既存の `@smogon/calc` を使う。
- ザシアン両形態、ゲッコウガとイワンコの特性、最大PP 5件を回帰テストで確認。D19 は固定版 Showdown の採録値と `@smogon/calc` Champions の両方に対して全16ロールを確認。
- 収録技の最大PPは Showdown の Champions `calculatePP` と全621件一致。`Past` の一致は修正前の120/125件から125/125件になった。
- 一時ディレクトリで既存のフィルタ済みデータを使い、`scripts/build-final-data.ts` を実行。フィルタ済みデータにある4技は既存の技レコードからPPを引き継ぎ、フィルタ済みデータにないタキオンカッターはレコードごと引き継ぐ。再生成後の5件も換算値と一致した。
- 台帳の人工局面40件を更新後の技データで再計算し、Showdown 採録値のダメージ範囲・順序付き16ロールと全件一致。
- typecheck、lint（エラー0・警告0）、build 成功。テストは全83ファイル・1,872件合格。既存のフィールド依存技の UI テストで React の `act(...)` 警告が1件出た。
