# ローカルの確認環境（Firebase エミュレータとローカルの GAS）

本番の Firebase と GAS に一切触れずに、全部の画面（ログインが必要な画面とディスプレイを含む）を手元で動かして確かめるための環境です。

## 起動

```sh
npm run dev:local
```

- Java 25 以上が必要です（Firebase エミュレータのため。ルールのテストと同じ）。
- 起動すると、次の3つが動きます。Ctrl+C でまとめて止まります。
  - Firebase エミュレータ（Auth と Realtime Database）。ルールは `firebase.rules.json` がそのまま効きます。
  - ローカルの GAS（`tools/local/gas-server.mjs`）。`code.gs` をそのまま Node で動かします。
  - 画面（Vite の開発サーバー、http://localhost:3000/subtitle-output-system/ ）。
- 起動のたびに、試し用のデータ（`tools/local/seed-data.mjs`）が入ります。途中で入れ直すときは、別のターミナルで `npm run local:seed` を実行します（入っているデータは消えます。ログインし直してください）。

## 使い方

| 画面 | 開き方 |
| --- | --- |
| ログイン | http://localhost:3000/subtitle-output-system/login.html 。Google のログイン画面の代わりに Auth エミュレータの画面が出るので、`operator1@example.com` か `operator2@example.com` を選ぶ |
| ディスプレイ | `display.html?evt=evt_local&sch=sch_day1&key=local-display-key-0000000000000000`（`key` はイベントの合言葉。本番では管理画面の「表示URLをコピー」で付く） |
| ディスプレイ（質問拡大版） | `display2.html?evt=evt_local&sch=sch_day1&key=local-display-key-0000000000000000`（`display.html` を `display2.html` に変えるだけ） |
| 質問フォーム | `question-form.html?token=tok-local-day1-0001`（2日目は `tok-local-day2-0001`） |
| GL 応募フォーム | `gl-form.html?evt=evt_local` |

- 試し用のデータ：イベント「確認用イベント」、日程「1日目」（今日）「2日目」（明日）、質問3件、Pick Up Question 2件、辞書2語（弘大・学食）、GL の募集設定。確認用のオペレーターは、内部スタッフとして登録済みです。
- DB の中身は、エミュレータの REST で見られます（`Bearer owner` はエミュレータだけの管理者の権限です）。

  ```sh
  curl -s -H "Authorization: Bearer owner" "http://127.0.0.1:9000/questionStatus.json?ns=demo-subtitle-default-rtdb"
  ```

## 仕組み

- 画面は、Vite の開発サーバーで `VITE_FIREBASE_EMULATOR=true` のときだけ、デモ用のプロジェクト（`demo-subtitle`）に切り替えてエミュレータにつなぎます（`src/services/firebase/emulator.js`）。
  - 本番のビルド（`npm run build`）では必ず無効です（`import.meta.env.DEV` が false になるため）。localhost 以外で開いたときも無効です。
  - デモ用のプロジェクトは、エミュレータ以外の Firebase のサービスには接続できません。
  - データベースは `getFirebaseDatabase()`、認証は `prepareAuth()`（どちらも `src/services/firebase/app.js`）で取得してください。直接 `getDatabase()` を呼ぶと、エミュレータにつながりません。
- GAS の呼び出し先（`GAS_API_URL`）は、ローカルの GAS に切り替わります。ローカルの GAS は、`code.gs` の外部への接続を次のように置き換えます。それ以外の宛先への接続はエラーにします（本番に出ていかないように）。
  - Realtime Database → Database エミュレータ（管理者の権限）
  - ID トークンの確認（identitytoolkit）→ Auth エミュレータ
  - サービスアカウントのトークン → 使わない
  - スプレッドシート → メモリ上の表。users シートは確認用のオペレーター2人
- そのため、`code.gs` を変えたときも、手作業で反映する前にこの環境で動きを確かめられます（GAS の実行時間や回数の制限は再現しません）。

## 気をつけること

- 本番の GAS と違い、同時に来たリクエストも1件ずつ順に処理します（GAS の排他制御の確認には使えません）。
- ログインの画面はポップアップで開きます。ブラウザの自動操作でポップアップを操作できないときは、ログイン画面で次を実行してからイベント管理画面（`operator.html`）を開くと、確認用のオペレーターでログインできます（Auth エミュレータだけが受け付ける、試し用の Google の資格情報です）。

  ```js
  const { storeAuthTransfer } = await import("/subtitle-output-system/src/services/auth-transfer.js");
  storeAuthTransfer({
    providerId: "google.com",
    signInMethod: "google.com",
    idToken: JSON.stringify({ sub: "local-google-1", email: "operator1@example.com", email_verified: true }),
    accessToken: ""
  });
  location.href = "/subtitle-output-system/operator.html";
  ```
- 上のやり方でログインしたあと、フルスクリーンにするかの確認を出したくないときは、同じ画面で `localStorage.setItem("events:fullscreen-preference", "normal")` を実行しておきます。

## ビルドしたページで確かめる

開発サーバー（`npm run dev:local`）とビルドしたページでは、CSS を読む順が違います（ビルドでは、部品と画面の CSS が `style.css` より先に読まれる）。同じ強さ（詳細度）の規則がぶつかると、開発サーバーでは出ない見た目の違いが、本番だけで出ることがあります。CSS を大きく変えたときは、ビルドしたページでも確かめます。

```sh
NODE_ENV=development VITE_FIREBASE_EMULATOR=true npx vite build --mode development --outDir <出力先>
```

- `--mode development` でビルドすると、CSS のまとめ方と読む順は本番と同じまま、エミュレータにつながります（`npm run dev:local` を動かしたままにしておく）。ふつうの `npm run build` では、エミュレータにはつながりません。
- 出力先を `python3 -m http.server` などで開き、上と同じ手順でログインします（`/subtitle-output-system/` の部分は、出力先を開いたときの場所に合わせる）。ビルドしたページでは `import()` で `auth-transfer.js` を読めないので、sessionStorage の `sos:operatorAuthTransfer` に、`storeAuthTransfer` と同じ形（`providerId`・`signInMethod`・`idToken`・`accessToken`・`timestamp`）を直接入れます。
