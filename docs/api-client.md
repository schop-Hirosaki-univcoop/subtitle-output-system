# GAS の窓口（gasApi）

画面から GAS（Google Apps Script の API）を呼ぶときは、`src/services/gas-api.js` の `gasApi` だけを使います。events の画面もテロップ操作も同じものを使い、画面ごとに作りません。

## 中身

- 呼ぶたびに、ログインしている人の Firebase の ID トークンを付けて POST する（GAS はすべての action でトークンを確かめる）
- URL は `src/services/gas-url.js`。手元の確認環境では、ローカルの GAS（`tools/local/gas-server.mjs`）に切り替わる
- 認証のエラーが返ったら、トークンを取り直して1回だけ送り直す
- 失敗したら `Error` を投げる。GAS が理由（`reason`。例 `"no-display"`）を返したら、`error.reason` に入れる（画面は文ではなく理由で分ける）

## 関数

| 関数 | 使いどころ |
| --- | --- |
| `gasApi.apiPost(payload)` | 結果を使う呼び出し（`ensureAdmin`・`lockDisplaySchedule`・バックアップと復元など） |
| `gasApi.logAction(actionName, details)` | 操作ログを書く（送出・送出クリア・未回答に戻す・原稿修正・Pick Up の追加など）。失敗しても画面には出さない |

`action` の名前は `src/lib/gas-actions.js` にまとめています（GAS 側の振り分けは `code.gs` の `doPost`）。

## ログイン画面のプリフライト

ログイン画面（`src/services/auth-preflight.js`）は、ログインの直後に同じ `createApiClient` で `ensureAdmin` を呼び、結果を sessionStorage に保存します。events の画面とテロップ操作は、その結果があれば `ensureAdmin` を呼び直しません（[ログインから画面が使えるようになるまで](./login-to-loader-flow.md)）。

## 例

```js
import { gasApi } from "../services/gas-api.js";
import { GAS_ACTIONS } from "../lib/gas-actions.js";

const response = await gasApi.apiPost({ action: GAS_ACTIONS.LOCK_DISPLAY_SCHEDULE, eventId, scheduleId, scheduleLabel });
gasApi.logAction("DISPLAY", `RN: ${name}`);
```
