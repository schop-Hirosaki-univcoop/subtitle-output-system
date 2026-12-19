# ログインから画面が使えるようになるまで

ログイン画面（`login.html`）から、イベント管理とテロップ操作の画面（`operator.html`）が使えるようになるまでの流れです。

## 流れ

1. **ログイン画面**（`src/components/LoginPage.vue`・`src/composables/useLoginFlow.js`）
   1. 「Google アカウントでログイン」で、ポップアップのログインをする（`signInWithPopup`）
   2. プリフライト（`src/services/auth-preflight.js` の `runAuthPreflight`）：GAS の `ensureAdmin` で、利用できるアカウント（`users` シートに載っている）かを確かめる。結果は sessionStorage に保存する（オペレーターの画面で `ensureAdmin` をもう一度呼ばないため）。使えないアカウントならログアウトする
   3. Google の資格情報を sessionStorage（`sos:operatorAuthTransfer`）に保存し（`src/services/auth-transfer.js` の `storeAuthTransfer`）、`operator.html` へ移る
2. **operator.html の events の画面**（`src/events/flow.js`・`src/services/events-auth.js`）
   1. ページごとに Firebase Auth の状態が別なので、引き継いだ資格情報でログインし直す（`consumeAuthTransfer` → `signInWithCredential`。資格情報が無ければ、プリフライトの結果から補う）。しばらく待ってもログインしていなければ、ログイン画面へ戻す
   2. ログインしたら、管理者の確認（プリフライトで済んでいれば省く）と、イベントの読み込みをする
3. **テロップ操作**（`src/operator/telop-session.js`）
   - `EventsApp.vue` が描いたあとで `initTelop`（`src/operator/telop.js`）を呼び、テロップ操作も `onAuthStateChanged` を見張る
   - ログインしたら：管理者の確認（プリフライトで済んでいれば省く）→ events の画面で選んでいるものを入れる → 質問・ディスプレイ・在席・ルビ辞書・右サイドテロップ・操作ログの購読を始める。準備の間は読み込み中の表示（`src/operator/loader-state.js`）を出す
   - ログアウトしたら：購読を止め、状態を初めに戻す

## 前提

- 資格情報の引き継ぎは sessionStorage（同じタブの中だけ）。新しいタブで `operator.html` を開いたときは、ログイン画面に戻る
- GAS は `src/services/gas-api.js` の `gasApi` だけを通して呼ぶ（[GAS の窓口](./api-client.md)）
- 画面の移り先は `src/lib/routes.js`（`login.html`・`operator.html`）
- 手元の確認環境では、ポップアップの代わりに資格情報を直接入れてログインできる（[ローカルの確認環境](./local-emulator.md)）
