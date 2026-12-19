# Vue の作りの決まり

ディスプレイ（`display.html`）以外の画面は、全部 Vue で作ります（2026-12-19 決定）。この文書は、その置き場所と書き方の決まりです。CSS の書き方は [CSS のルール](./css-rules.md)、大きさと色は [デザインの基準](./design-tokens.md)、ボタンや呼び方は [画面の決まり](./ui-conventions.md) に従います。

今は移している途中です。events の画面とテロップ操作は、1つの Vue のアプリ（`EventsApp.vue`）になりました（`scripts/events`・`scripts/operator` はなくした）。新しく作るものと、移すものは、この決まりに合わせます。

## 対象

| 画面 | 作り |
| --- | --- |
| events の画面（`operator.html`）とテロップ操作 | Vue のアプリ1つ（移している途中） |
| ログイン・質問フォーム・GL 応募フォーム | Vue（済んでいる） |
| ディスプレイ（`display.html`） | **Vue にしない**。OBS のブラウザソースで動き、JS を減らす決まり（[ディスプレイの決まり](./display-rules.md)） |

## 置き場所

| 場所 | 置くもの | Vue | DOM |
| --- | --- | --- | --- |
| `src/components/` | 部品（`.vue`）。見た目と、押したときに操作を呼ぶこと | 使う | 部品の中だけ |
| `src/<画面>/…-state.js` | 画面の状態（`reactive` のモジュール）と、状態から表示を決める関数 | `reactive` だけ | 使わない |
| `src/<画面>/<領域>.js` | その領域の操作と見張り（例 `src/events/flow.js`・`gl-panel.js`）。購読などは `init…()` で始め、止める関数を返す | `watch`・`computed` | フォーカス・スクロール・大きさを読むときだけ |
| `src/composables/` | 部品から使う、状態と操作のひとまとまり（`use…`） | 使う | 使わない |
| `src/services/` | Firebase と GAS の読み書き・購読 | 使わない | 使わない |
| `src/lib/` | Vue にも DOM にも Firebase にも依存しない関数（パス、日付、文字列など）。ディスプレイからも読む | 使わない | 使わない |
| `src/main-*.js` | 画面ごとの入口（`createApp` とマウント） | 使う | マウント先だけ |
| `scripts/display/` | ディスプレイ（Vue にしない） | 使わない | 使う |

`scripts/` に残るのはディスプレイだけです（`scripts/events`・`scripts/operator`・`scripts/question-form`・`scripts/gl-form`・`scripts/shared` は `src` に移した）。

## 状態

- 状態は、領域ごとに `reactive` のモジュール1つに置きます（今の `src/events/events-panel-state.js` などと同じ形）。**Pinia は入れません**（依存を増やさず、今の形に合わせられるため）。
- 1つの事実は1か所にだけ置きます。ほかから求められる値は、状態に写さず `computed`（か、状態を受け取る関数）で求めます。
- 状態を書き換えるのは、その領域の操作（関数）だけです。部品は操作を呼び、状態を直接書き換えません（入力欄の `v-model` で、その部品のための状態を書くのは例外）。
- 普通のオブジェクトの状態と Vue の状態を、代入の見張りでつながない（テロップ操作にあった `state-observer.js`・`view-refresh.js` はなくした）。

## 部品と操作のつなぎ方

- 部品に渡す操作は、状態のモジュールに置いた `use…Actions()` で受け取ります（中身は `inject`。部品が `inject(KEY)` を直接呼ばない）。
- 操作を渡すのは、画面の一番上の部品です（`EventsApp.vue`。テロップ操作の分は `src/operator/telop.js` の `telopProvides` をまとめて渡す）。
- 画面の流れや購読を始めるのも、画面の一番上の部品です（`src/events/<領域>.js` の `init…` と、テロップ操作の `initTelop` を呼び、外すときに止める）。

## パネルの切り替え

- **vue-router は入れません。** 開いているパネルは状態（選択の状態の「開いているパネル」）に持ち、部品はそれを見て出し入れします。URL は今と同じ1ページです。
- パネルの番号キーと順番は、今と同じ `SHORTCUT_KEY_TO_PANEL` の1か所で決めます。

## Firebase と GAS

- 読み書きと購読は `src/services/` の関数にします。部品と状態のモジュールは Firebase の SDK を直接読みません。
- 購読は service が始めて止め、届いた値を状態に入れます。購読を止める関数を、始めた側が持ちます。
- データベースは `getFirebaseDatabase()`、認証は `prepareAuth()` で取ります（直接 `getDatabase()` を呼ぶと、手元の確認環境のエミュレータにつながらない）。DB のパスは `rtdb-paths.js` の関数で作ります。
- GAS の action の名前は `gas-actions.js` から使います。失敗は日本語の文ではなく `reason` で分けます。

## CSS

- 部品の見た目は、その部品の `<style scoped>` に書きます。部品を消せば、見た目も一緒に消えるようにするためです。
- 全体の CSS（今の `style.css`）に残すのは、次のものだけです。
  - 大きさと色の変数（`:root`。[デザインの基準](./design-tokens.md)）
  - リセットと、`[hidden]{display:none !important}` などの全体の決まり
  - いくつもの部品で同じに使う形（ボタン・ダイアログの枠・入力欄など）
- `scoped` の中でも [CSS のルール](./css-rules.md) ①〜⑦ に従います。`npm test`（`tests/css-rules.test.mjs`）は `.vue` の `<style>` も確かめます。
- セレクタに書いたクラス・id は、どこかの部品・画面・スクリプトで使われていなければなりません（`tests/css-unused.test.mjs`。使わなくなった規則は消す）。
- `style` 属性は書きません（`:style` で変数を渡すのは、位置など、CSS で決められないものだけ）。

## テスト

- 状態から表示を決める関数、service の中の Firebase を使わない部分、`src/lib/` の関数は、`node --test` でテストします（今と同じ）。
- 部品のテスト（`@vue/test-utils`）は入れません。部品は、手元の確認環境（`npm run dev:local`）でブラウザで確かめます。

## 移し方

- 1つの PR で、1つのパネルか1つの仕組みだけを移します。どの PR のあとでも main がそのまま動くようにします（GitHub Pages に自動で出るため）。
- GAS・ルール・データの形は変えません。
- 移したら、そのパネルの操作を手元の確認環境で一通り確かめます。
- 移す順番：① 土台（events の画面の骨組みを `App.vue` に、ダイアログの外枠を共通の部品に）→ ② events の画面のパネルと仕組み → ③ テロップ操作（同じ Vue のアプリに入れ、`window.operatorEmbed` をなくす）→ ④ フォームと共通の関数（`scripts/*` を `src/services`・`src/lib` へ）→ ⑤ CSS（部品の `<style scoped>` へ）。①〜⑤ は済んだ（`scripts/` に残るのはディスプレイだけ）
