# ブラウザに保存するものと、テロップ操作が読み書きする場所

画面が、ブラウザとデータベース（Firebase Realtime Database）のどこに何を置いているかの一覧です。新しく保存するものを足すときは、ここに足し、同じ役目の場所を別に作らないようにします。データの形の細かいところは [Firebase のデータ構造](./firebase-data-structure.md) にあります。

## 1. ブラウザに保存するもの

| 場所 | キー | 書く所・読む所 | 中身 |
| --- | --- | --- | --- |
| sessionStorage | `sos:operatorAuthTransfer` | ログイン画面が書き、operator.html が読んで消す（`src/services/auth-transfer.js`） | Google の資格情報（`providerId`・`signInMethod`・`idToken`・`accessToken`・`timestamp`）。ページをまたいでログインし直すため |
| sessionStorage（使えなければ localStorage） | `sos:authPreflightContext` | ログイン画面のプリフライトが書き、events の画面とテロップ操作が読む（`src/services/auth-preflight.js`） | 確かめた結果（`uid`・`email`・資格情報・`admin.ensuredAt` など）。`ensureAdmin` を呼び直さないため |
| sessionStorage | `sos:authDebugLog` | ログインの各所が書く（`src/services/auth-debug-log.js`） | ログインの流れの記録（調べるとき用） |
| localStorage | `events:fullscreen-preference` | events の画面（`src/events/fullscreen-preference.js`） | ログインしたときにフルスクリーンにするか |
| localStorage | `telop-ops-questions-subtab` | テロップ操作（`src/operator/telop-context.js`） | 最後に開いた質問の種類（`all`・`normal`・`puq`） |
| localStorage | `qa.printSettings.v1` | 印刷（`src/lib/print-utils.js`・`src/events/print.js`） | 用紙・向き・余白などの印刷の設定 |

## 2. テロップ操作が読み書きする場所（データベース）

テロップ操作の動きは `src/operator/`、Firebase とのやり取りは `src/services/` にあります。パスはイベント・日程ごとで、`eventId` が無いときは読み書きしません。

| パス | 読む・書く | 使う所 | 役目 |
| --- | --- | --- | --- |
| `questionIntake/events`・`questionIntake/schedules` | 読む | `question-streams.js` | イベントの名前、日程の名前と時間（バナー・一覧・CSV） |
| `questionIntake/tokens` | 読む | `src/services/event-question-source.js` | 選んでいるイベントの質問フォームのリンク。そのリンクで届いた質問だけを購読する |
| `questions/normal/{uid}`・`questions/pickup/{uid}` | 読む（原稿修正・Pick Up は書く） | `event-question-source.js`・`question-edit.js`・`pickup.js` | 質問。日程は `token` から決める |
| `questionStatus/{eventId}/{scheduleId}/{uid}` | 読む・書く | `question-streams.js`・`telop-actions.js` | 回答済み・選択中。置き場所は `src/lib/question-list-model.js` の `addQuestionStatusUpdates` が決める |
| `render/events/{eventId}/{scheduleId}` | 読む | `render-monitor.js` | ディスプレイの表示の状態（`phase`・`updatedAt`・`nowShowing`） |
| `render/events/{eventId}/{scheduleId}/nowShowing/uid` | 書く | `telop-actions.js` | 送出する質問（`uid` だけ。名前と質問は `uid` から引く） |
| `render/events/{eventId}/{scheduleId}/sideTelops/right` | 読む・書く | `side-telop.js` | 右サイドテロップの文言と、表示中の番号 |
| `render/events/{eventId}/sessions/{uid}` | 読む | `display-monitor.js` | ディスプレイのセッション（つながっているか・割り当て） |
| `render/events/{eventId}/activeSchedule` | GAS が書く | `display-lock.js`（GAS の `lockDisplaySchedule` を呼ぶ） | ディスプレイの日程の割り当て（[日程の競合処理](./schedule-conflict.md) の唯一の正解） |
| `render/displayPresence/{uid}` | 読む（古いものは消す） | `display-monitor.js` | ディスプレイの在席 |
| `operatorPresence/{eventId}/{sessionId}` | 読む | `operator-presence.js` | オペレーターの在席（書くのは events の画面の `useHostPresence.js` だけ） |
| `dictionary/{uid}` | 読む・書く | `dictionary.js` | ルビ辞書（ディスプレイも同じ辞書を読む） |
| `signals/logs` | 読む | `logs.js` | 操作ログが増えた知らせ（中身は使わない） |
| `logs/history` | 読む | `logs.js` | 操作ログ（書くのは GAS の `logAction`） |
