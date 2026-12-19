# リファクタリング評価軸

このドキュメントは、リファクタリングの要否と方向を判断するための **評価軸（十干：甲〜癸）** を定義します。
別プロジェクト（Rust / Vue.js）で使っている評価軸を、本プロジェクトの構成に合わせて読み替えたものです。

- **画面（クライアント）**: GitHub Pages で配信する静的サイト。Vue 3 + Vite（`src/`）。ディスプレイだけは Vue を使わない（`scripts/display/`）
- **サーバー処理**: Google Apps Script（`code.gs`）。`doGet` / `doPost` が `action` ごとに処理を振り分けます
- **データ**: Firebase Realtime Database と、それを守るセキュリティルール（`firebase.rules.json`）

コーディング規約（命名・ファイルサイズなど）は [開発標準](./development-standards.md) を参照してください。このドキュメントでは「構造として良いか」を判断します。

---

## 目次

1. [評価軸の一覧](#評価軸の一覧)
2. [元の評価軸からの変更点](#元の評価軸からの変更点)
3. [各軸の詳細](#各軸の詳細)
4. [評価の進め方](#評価の進め方)
5. [評価記録テンプレート](#評価記録テンプレート)

---

## 評価軸の一覧

適用対象の略記: **JS** = JavaScript（`src/` の状態・動き・service・lib と `scripts/display/`）、**Vue** = Vue の部品・composable（`src/components/`・`src/composables/`）、**GAS** = `code.gs`、**Rules** = `firebase.rules.json`

| 軸 | 識別子 | 適用対象 | 問い |
| :---: | --- | :---: | --- |
| **甲** 凝集度 | `axis_cohesion` | 共通 | 1つのファイル・関数・部品に、無関係な責務が混ざっていないか |
| **乙** 結合度 | `axis_coupling` | 共通 | 変更したとき、無関係な所まで修正が波及しないか（画面・GAS・DB・ルールの間も含む） |
| **丙** 薄いラッパー | `axis_thin` | 共通 | 独自の責務も変換も持たず、横流しするだけの層が無いか |
| **丁** 貧血のデータ | `axis_anemic` | 共通 | データと、それを扱う判断が不自然に離れていないか |
| **戊** 不正状態の表現 | `axis_illegal_state` | 共通 | 複数の `boolean` や `null` 許容値の組み合わせで、ありえない状態を許していないか |
| **己** 基本型への執着 | `axis_primitive` | 共通 | ID・DB パス・`action` 名・シートの列番号などが、生の文字列や数値のまま散らばっていないか |
| **庚** 境界での型変換 | `axis_parse_boundary` | 共通 | 外部入力を境界で一度だけ解釈せず、生のまま深い層まで引き回していないか |
| **辛** 状態の連鎖 | `axis_state_chain` | JS / Vue | `watch` やリスナーの連鎖で、手続き的に状態を同期していないか |
| **壬** UIとロジックの混在 | `axis_ui_logic` | JS / Vue | 描画以外の状態管理・通信・購読が、画面の部品に残っていないか |
| **癸** 信頼境界の所在 | `axis_trust_boundary` | GAS / Rules / JS | 認可や入力検証を、改ざんできるクライアント側だけに頼っていないか |

---

## 元の評価軸からの変更点

| 軸 | 元の評価軸 | 本プロジェクト | 理由 |
| :---: | --- | --- | --- |
| 戊 | `Option` / `bool` の組み合わせ | `boolean` フラグ / `null` / `undefined` の組み合わせ | JS には型による排他がないため、状態を表す文字列（`status`）に寄せて表現します |
| 己 | 主に Rust | **共通** | JS / GAS には型による区別（newtype）がなく、生の文字列が混ざりやすいため。むしろ影響が大きい軸です |
| 庚 | 共通 | 共通（境界を具体化） | 境界は `doPost` の `e`、RTDB の `snapshot.val()`、URL パラメータ、`localStorage`、スプレッドシートの行 |
| 辛 | `watch` の連鎖 | `watch` の連鎖 **＋ RTDB リスナー（`onValue`）の連鎖** | Vanilla JS 側では、購読コールバックが別の状態を書き換える形で連鎖が起きるため |
| 壬 | `setup()` | `setup()` **＋ Vanilla JS の `app.js` / パネル** | Vanilla JS では画面クラスがロジックを抱えやすいため |
| 癸 | 所有権の歪み（Rust 固有） | **信頼境界の所在**（本プロジェクト固有） | 所有権の概念がない代わりに、「静的サイトのコードは誰でも書き換えられる」という制約が設計上もっとも重要なため |

---

## 各軸の詳細

各軸は「兆候」「確認方法」「改善の方向」「やりすぎ注意」の順に記載します。
確認方法のコマンドは、リポジトリのルートで実行することを想定しています。

### 甲 凝集度 `axis_cohesion`

**問い**: 1つのファイル・関数・部品に、無関係な責務が混ざっていないか

**兆候**
- 1ファイルが DOM 操作、Firebase の読み書き、GAS 呼び出し、日付整形、印刷をすべて持っている
- `code.gs` の1つの関数が、認証・シート操作・メール送信・ログ記録を順番にこなしている
- ファイルの説明を一文で書けず、「〜と〜と〜を行う」になる
- [開発標準](./development-standards.md#ファイルサイズの目安) の「要改善」（JS 1,500 行以上）に該当する

**確認方法**
```sh
# 行数の多い JS ファイル
find src scripts -name "*.js" -o -name "*.vue" | xargs wc -l | sort -n | tail -10
# Firebase の SDK を、services 以外が直接読んでいないか（ディスプレイを除く）
grep -rln "firebase/sdk-\|gstatic.com/firebasejs" src | grep -v "^src/services/"
```

**改善の方向**
- 責務ごとに、状態（`…-state.js`）・動き（`src/<画面>/<領域>.js`）・service・lib に切り出す（[Vue の作りの決まり](./vue-architecture.md)）
- GAS は「`action` の振り分け」「認可」「業務処理」「シート操作」を別関数にする

**やりすぎ注意**: 数十行のために新しいファイルを作ると、丙（薄いラッパー）が増えます。「別々の理由で変更されるか」で判断してください。

---

### 乙 結合度 `axis_coupling`

**問い**: 変更したとき、無関係な所まで修正が波及しないか

**兆候**
- RTDB のデータ構造を1か所変えると、複数の画面・GAS・`firebase.rules.json` を同時に直す必要がある
- GAS のレスポンスの形を変えると、呼び出し元の画面すべてを直す必要がある
- `window` やモジュールのグローバル変数を経由して、画面同士が互いの内部状態を読んでいる
- 画面の部品が、Firebase や GAS を直接呼んでいる（service を通していない）

**確認方法**
```sh
# 部品が Firebase・GAS を直接 import していないか
grep -rn "services/firebase\|gas-api" src/components
# グローバル変数への書き込み
grep -rn "window\.[a-zA-Z_]* *=" scripts src
```

**改善の方向**
- 複数の場所が知る必要があるもの（DB パス、API の入出力の形）は `src/lib/`（パス）と `src/services/`（読み書き）に一本化する
- 領域同士（`src/events/`・`src/operator/`）は、公開した状態と関数だけを通じてやり取りする

**やりすぎ注意**: 結合をゼロにはできません。「一緒に変わるべきものが一緒にある」状態なら問題ありません。

---

### 丙 薄いラッパー `axis_thin`

**問い**: 独自の責務も変換も持たず、横流しするだけの層が無いか

**兆候**
- 引数をそのまま別の関数に渡して、戻り値をそのまま返すだけの関数やクラス
- `manager.foo()` が `this.app.foo()` を呼ぶだけ、という委譲の連鎖
- 中身が1行だけの composable（`src/composables/`）
- GAS で `doPost` → `handleX_` → `processX_` → `doX_` と、何もせずに渡していく関数

**確認方法**
```sh
# 本体が return 1行だけのメソッドの候補
grep -rn -A2 "^  [a-zA-Z]*(.*) {$" scripts | grep -B1 -A1 "return this\.[a-zA-Z.]*(.*);$" | head -40
```

**改善の方向**
- 呼び出し元から直接呼ぶ。または、層に意味（検証・変換・エラー処理・ログ）を持たせる

**やりすぎ注意**: テストのための差し替え口や、Firebase SDK などの外部依存を1か所に閉じ込めるための層は、薄くても残す価値があります（例: `src/services/gas-api.js` で GAS 呼び出しを一本化している層）。

---

### 丁 貧血のデータ `axis_anemic`

**問い**: データと、それを扱う判断が不自然に離れていないか

**兆候**
- 「質問が回答済みか」「参加者が受付期間内か」といった判定が、複数の画面にそれぞれ書かれている
- `snapshot.val()` で得たオブジェクトを各所で直接見て、毎回 `q.status === "answered" && !q.hidden` のように判断している
- 画面側と GAS 側で、同じ判定を別々に実装している

**確認方法**
```sh
# 同じプロパティ判定があちこちにないか（例）
grep -rn "\.status ===" scripts src | wc -l
grep -rn "\.status ===" scripts src | cut -d: -f1 | sort | uniq -c | sort -rn
```

**改善の方向**
- データの種類ごとに、判定関数をまとめたモジュールを作る（例: `isAnswered(question)`、`canSubmit(participant, now)`）
- クラスにする必要はありません。データと同じファイルに、純粋な関数として置くだけで十分です

**やりすぎ注意**: 画面固有の表示判定（「この色で出す」など）まで集めると、甲（凝集度）を損ないます。

---

### 戊 不正状態の表現 `axis_illegal_state`

**問い**: 複数の `boolean` や `null` 許容値の組み合わせで、ありえない状態を許していないか

**兆候**
- `isLoading` と `isError` と `isDone` が別々にあり、`isLoading && isDone` のような矛盾した状態を作れてしまう
- `data` が `null` かつ `error` も `null` なのに読み込み完了、のような状態が起こりうる
- RTDB 上で、`selected: true` の質問が複数存在しうる構造になっている

**確認方法**
```sh
# 状態フラグが多いファイル
grep -rcn "is[A-Z][a-zA-Z]* *[=:] *\(true\|false\)" scripts src | sort -t: -k2 -rn | head
```

**改善の方向**
- 状態を1つの文字列にまとめる: `status: "idle" | "loading" | "success" | "error"`（JSDoc で列挙を明記）
- 状態ごとに必要なデータだけを持たせる: `{ status: "error", error }` / `{ status: "success", data }`
- 排他であるべきデータは RTDB の構造で表現し（例: 選択中の質問 ID を1つだけ保持する）、`firebase.rules.json` の `.validate` でも縛る

**やりすぎ注意**: 本当に独立した2つの性質（「ミュート中か」と「全画面か」など）は、別々の `boolean` のままで正しいです。

---

### 己 基本型への執着 `axis_primitive`

**問い**: ID・DB パス・`action` 名・シートの列番号などが、生の文字列や数値のまま散らばっていないか

**兆候**
- `` `events/${eventId}/schedules/${scheduleId}` `` のような RTDB パスを、各ファイルで手書きしている
- 引数の `eventId` と `scheduleId` を取り違えても気づけない（どちらもただの文字列）
- GAS の `action` 名（`"lockDisplaySchedule"` など）が、画面側とGAS側でそれぞれ文字列リテラルとして書かれている
- `sheet.getRange(row, 7)` のように、列番号がそのまま書かれている
- 空の ID の扱い（`""` / `null` / 既定値）が場所によって違う

**確認方法**
```sh
# パスの手書き（shared/channel-paths.js 以外）
grep -rn "\`[a-zA-Z]*/\${" scripts src | grep -v channel-paths.js
# 列番号の直書き
grep -n "getRange([^)]*, *[0-9]" code.gs | head
```

**改善の方向**
- パスの組み立ては `src/lib/channel-paths.js` のような専用モジュールに集約する（既に `normalizeEventId` / `normalizeScheduleId` があるので、これに寄せる）
- `action` 名やシートの列は定数（`constants.js`、GAS 側は定数オブジェクト）にする
- 取り違えやすい ID は、引数をオブジェクトで受け取る（`fn({ eventId, scheduleId })`）だけでも効果があります

**やりすぎ注意**: JS で ID ごとにクラスを作る（Rust の newtype の真似）のは割に合いません。「正規化と組み立ての場所を1か所にする」ことを目標にしてください。

---

### 庚 境界での型変換 `axis_parse_boundary`

**問い**: 外部入力を境界で一度だけ解釈せず、生のまま深い層まで引き回していないか

**本プロジェクトの境界**
| 境界 | 生の入力 |
| --- | --- |
| GAS の入口 | `doGet(e)` / `doPost(e)` の `e`（`parseBody_` で解析） |
| RTDB の読み取り | `snapshot.val()`（`null`、欠けたキー、古い形式のデータがありうる） |
| GAS の応答 | `fetch` の `res.json()` |
| ブラウザ | URL パラメータ、`localStorage` / `sessionStorage`、フォーム入力 |
| スプレッドシート | `getValues()` の2次元配列（空セル、数値になった文字列、日付型） |

**兆候**
- 深い層の関数の中で `String(x ?? "").trim()` や `Number(x) || 0` を繰り返している
- 同じ値の存在チェック（`if (!data || !data.items)`）が、複数の層に散らばっている
- GAS の業務処理関数が `e.parameter` を直接見ている
- `getValues()` の `row[3]` を、変換せずに画面まで返している

**確認方法**
```sh
# 防御的な変換が散らばっていないか
grep -rn "String(.*?? *\"\")" scripts src | cut -d: -f1 | sort | uniq -c | sort -rn | head
grep -n "e\.parameter" code.gs | head
```

**改善の方向**
- 境界で一度だけ「解釈して、正しい形のオブジェクトにする」関数を通す（例: `parseQuestion(raw)` → 欠けたキーは既定値、形が合わなければエラー）
- それより内側の関数は、解釈済みのオブジェクトだけを受け取り、防御的なチェックをしない
- GAS では `parseBody_` の直後に、`action` ごとの入力を検証・整形する

**やりすぎ注意**: スキーマ検証ライブラリを入れる必要はありません。小さな `parseXxx` 関数で十分です。

---

### 辛 状態の連鎖 `axis_state_chain`

**問い**: `watch` やリスナーの連鎖で、手続き的に状態を同期していないか

**兆候**
- **Vue**: `watch(a, () => { b.value = ... })` → `watch(b, () => { c.value = ... })` と連鎖している
- **Vue**: 他の値から計算できる値を、`watch` でコピーして持っている（`computed` で済む）
- **JS**: `onValue` のコールバックが別の RTDB パスに書き込み、それを別の `onValue` が受けて、さらに書き込む
- **JS**: 状態を変えたあと、`updateA(); updateB(); renderC();` を毎回手で呼び忘れないようにしている

**確認方法**
```sh
grep -rn "watch(" src | cut -d: -f1 | uniq -c
# onValue のコールバック内での書き込み（目視で確認）
grep -rn -A15 "onValue(" scripts | grep -n "set(\|update(\|push(" | head
```

**改善の方向**
- 計算できる値は `computed`（Vue）または「状態から描画を作る関数」（JS）にする
- 「元になる状態」を1つに決め、そこから他を導く
- RTDB への連鎖的な書き込みは、1回の `update()` でまとめて書く（複数パスの同時更新）

**やりすぎ注意**: 外部への副作用（保存、通信、DOM のフォーカス移動）のための `watch` は正当な使い方です。

---

### 壬 UIとロジックの混在 `axis_ui_logic`

**問い**: 描画以外の状態管理・通信・購読が、画面の部品に残っていないか

**兆候**
- **Vue**: `<script setup>` / `setup()` の中に、Firebase の購読、GAS 呼び出し、データの整形がそのまま書かれている
- **JS**: パネルのクラスが、DOM の組み立てと RTDB の購読と業務判断をすべて持っている
- **共通**: `onValue` で購読したまま解除していない（画面を切り替えるとリスナーが増え続ける）
- **共通**: ロジックを試すには、画面を開いて操作するしかない

**確認方法**
```sh
# Vue コンポーネントで firebase / fetch を直接使っているもの
grep -ln "firebase\|fetch(" src/components/*.vue
# 購読数と解除数の差（目安）
grep -rc "onValue(" scripts src | grep -v ":0"
grep -rc "off(\|unsubscribe" scripts src | grep -v ":0"
```

**改善の方向**
- **Vue**: 通信・購読・状態は `src/composables/` に移し、コンポーネントは表示とイベントの受け渡しに集中させる
- **JS**: 既存の `managers/`（ロジック）と `panels/`（表示）の分け方に寄せる
- 購読は「開始と解除を同じ場所に置く」（composable なら `onUnmounted`、JS なら `dispose()`）

**やりすぎ注意**: 表示専用の小さな状態（開閉、ホバー）まで composable に出すと、丙（薄いラッパー）になります。

---

### 癸 信頼境界の所在 `axis_trust_boundary`

**問い**: 認可や入力検証を、改ざんできるクライアント側だけに頼っていないか

GitHub Pages のコードは誰でも読めて、ブラウザ上で書き換えられます。**画面側の判定は「使いやすさのため」、GAS と `firebase.rules.json` の判定は「守るため」** と役割を分けて考えます。

**兆候**
- 「管理者のときだけボタンを表示する」だけで、RTDB への書き込みはルールで止めていない
- 文字数や必須項目の検証が画面側にしかなく、GAS や `.validate` で再確認していない
- GAS の `action` の中に、`requireAuth_` / `assertOperator_` / `assertOperatorForEvent_` を通らないものがある
- ID トークンの検証結果ではなく、リクエスト本文に入っている `uid` やメールアドレスを信じている
- 画面側と GAS 側で認可の条件が食い違っている（片方だけ直した）

**確認方法**
```sh
# action の一覧と、認可チェックの呼び出し箇所を突き合わせる
grep -n "case \"\|Actions = new Set" code.gs | head -40
grep -n "requireAuth_(\|assertOperator" code.gs | wc -l
# 書き込みに条件がないルール
grep -n "\".write\": *true" firebase.rules.json
```

**改善の方向**
- すべての書き込み経路（GAS の `action`、RTDB の各パス）に、サーバー側（GAS / Rules）の認可と検証を置く
- 画面側の検証は、同じ条件をサーバー側にも持たせたうえでの「早めの案内」として残す
- 新しい `action` や RTDB パスを追加するときは、本軸を必ず確認する

**やりすぎ注意**: 読み取り専用の公開データ（表示画面の字幕など）まで厳しくすると、運用の妨げになります。何を守るべきかは [要件定義書](../specifications/requirements.md) と [基本設計書](../specifications/basic-design.md) の認可設計に従ってください。

---

## 評価の進め方

1. **対象を決める**: ファイル単位、または機能単位（例: `src/operator/`、`code.gs` の `action` 群）
2. **適用対象の軸だけを見る**: 一覧表の「適用対象」に該当しない軸は「対象外」とする
3. **各軸を3段階で判定する**
   - **良**: 問題なし
   - **注意**: 問題はあるが、今すぐ直さなくてよい
   - **要改善**: 変更のたびに困っている、または不具合・セキュリティの原因になりうる
4. **優先順位をつける**: 「癸（信頼境界）の要改善」は最優先。それ以外は「よく変更する場所 × 要改善」から手をつける
5. **1回のプルリクエストでは1つの軸だけ直す**: 複数の軸を同時に直すと、レビューも切り戻しも難しくなります

---

## 評価記録テンプレート

評価結果はプルリクエストの説明、または `docs/` の作業記録に、以下の形式で残します。

```markdown
## リファクタリング評価: <対象のファイル・機能>

評価日: YYYY-MM-DD

| 軸 | 識別子 | 判定 | 根拠（ファイル:行） | 対応方針 |
| :---: | --- | :---: | --- | --- |
| 甲 | `axis_cohesion` | 良 / 注意 / 要改善 / 対象外 | | |
| 乙 | `axis_coupling` | | | |
| 丙 | `axis_thin` | | | |
| 丁 | `axis_anemic` | | | |
| 戊 | `axis_illegal_state` | | | |
| 己 | `axis_primitive` | | | |
| 庚 | `axis_parse_boundary` | | | |
| 辛 | `axis_state_chain` | | | |
| 壬 | `axis_ui_logic` | | | |
| 癸 | `axis_trust_boundary` | | | |

### 今回直すもの
- 

### 見送るもの（理由）
- 
```
