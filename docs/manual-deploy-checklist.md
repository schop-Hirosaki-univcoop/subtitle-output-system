# 手動デプロイ チェックリスト（Firebase ルール / code.gs）

GitHub Pages（`scripts/`、`src/`、HTML）は、`main` にマージすると GitHub Actions が自動でデプロイします。
一方で、**`firebase.rules.json` と `code.gs` は自動では反映されません**。リポジトリを直しただけでは本番は変わらないので、このドキュメントの手順で手作業で反映してください。

- [A. 未反映の変更一覧](#a-未反映の変更一覧)（← まずここを見る）
- [B. Firebase ルールの反映手順](#b-firebase-ルールの反映手順)
- [C. code.gs の反映手順](#c-codegs-の反映手順)
- [D. 反映の順番の考え方](#d-反映の順番の考え方)

> 反映を GitHub Actions（CI）に組み込む手順は、[Firebase ルールと GAS の反映を CI に組み込む手順](./ci-backend-deploy-guide.md) にまとめています。

---

## A. 未反映の変更一覧

`firebase.rules.json` か `code.gs` を変更するプルリクエストを作ったら、ここに1行追加します。
本番に反映したら「反映済み」に日付を入れます。**「反映済み」が空の行が残っていたら、反映を忘れています。**

| PR / ブランチ | 対象 | 内容 | 反映の前提 | 反映済み |
| --- | --- | --- | --- | --- |
| `chore/remove-unused-question-queue-actions` | code.gs | 使われていない質問のキューの処理（`submitQuestion`・`processQuestionQueue`・`processQuestionQueueForToken` と、その関数）を削除する。質問フォームは Firebase に直接書き込んでいて、これらを呼んでいない。すべての action でログインの確認をするようになる | GAS を反映すれば効く。画面からは呼んでいないので、順番の制約は無い。反映後、Apps Script の「実行数」に `Unknown action` が出ていないことを確かめる | |
| `fix/rules-assignment-delete-only` | firebase.rules.json | ディスプレイの割り当て（`render/events/{eventId}/activeSchedule`）とローテーション（`rotationAssignments`）は GAS だけが書く。画面（オペレーター）からは、日程・イベントの削除のときの削除だけを許す | 反映すれば効く。画面がここに書くのは削除だけなので、順番の制約は無い。反映後、試し用の日程をディスプレイに表示させてから削除し、削除が成功することを確かめる | |
| `fix/rules-validate-dictionary-status` | firebase.rules.json | ルビ辞書（`dictionary`）の1語の形を決める（語は50文字・読みは100文字まで、有効・無効は真偽値、決まった項目だけ）。質問の状態は `answered`・`selecting`・`updatedAt` だけにする。使っていない `questionIntake/submissionErrors` は、消すことだけを許す | 反映すれば効く。画面は前からこの形で書いているので、順番の制約は無い。反映後、ルビ辞書の追加・編集・有効と無効の切り替え・削除と、質問の送出・送出クリアができることを確かめる | |
| `fix/gas-length-limits` | code.gs | GAS が書く操作ログの種類（64文字）と詳細（2,000文字）を、長ければ切り詰める。ルビ辞書の追加・更新で、語（50文字）と読み（100文字）の長さを確かめる（ルールの `dictionary` と同じ上限） | GAS を反映すれば効く。順番の制約は無い。反映後、ルビ辞書を追加できることと、操作ログが記録されることを確かめる | |
| `fix/display-approval-per-event` | 画面・firebase.rules.json・code.gs・データの削除 | ディスプレイの承認をイベントごとにする。「表示URLをコピー」の URL にイベントごとの合言葉（`key`。`displayKeys/{eventId}`）を入れ、ディスプレイはセッションに合言葉を入れる。ルールは合言葉の合うセッションだけを受け付け、GAS は合言葉の合う有効なセッションだけを `screens/approved/{eventId}/{uid}` で承認する（日程を設定するたびに入れ替える）。ディスプレイが書ける場所を、自分のセッションと表示状態（`state`）だけにする | **同じ日に続けて**：① PR をマージし、GitHub Pages のデプロイ完了を確認 → ② code.gs を反映 → ③ ルールを反映 → ④ Firebase コンソールで、古い形の承認（`screens/approved` の直下にある、値が `true` のもの）を削除 → ⑤ イベントごとに管理画面で「表示URLをコピー」し、OBS のブラウザソースの URL をその URL にする（合言葉の無い URL では、ディスプレイが登録できない）。①〜③の間はディスプレイがつながらない（本番で使う前に行う）。反映後、日程を設定するとディスプレイに質問が出ることを確かめる | |
| `fix/backup-split-cells` | code.gs | DB のバックアップを、新しい「rtdbBackups」シートに、40,000 文字ずつ複数の行に分けて保存する（1つのセルは 50,000 文字までで、DB がそれより大きいと保存できなかった）。復元は最新の1回分の行を組み立てる。新しいシートにまだ無ければ、以前の「backups」シートの最後の行を復元する | GAS を反映すれば効く。順番の制約は無い。反映後、管理画面の「バックアップ」を押し、スプレッドシートに「rtdbBackups」シートができて行が入ることを確かめる（復元は試さなくてよい） | |
| `chore/gas-remove-rotation` | code.gs | 画面から呼ばれていない action を削除する（日程のローテーション `saveScheduleRotation`・`clearScheduleRotation`、`deleteTerm`、`whoami`）。あわせて使われていない関数と変数を消す。日程を設定したときに古いローテーションのデータを消す処理は残す | GAS を反映すれば効く。画面からは呼んでいないので、順番の制約は無い。反映後、Apps Script の「実行数」に `Unknown action` が出ていないことを確かめる | |
| `refactor/gas-remove-dictionary-actions` | code.gs | ルビ辞書の action（`addTerm`・`updateTerm`・`toggleTerm`・`batchDeleteTerms`・`batchToggleTerms`）と、それだけが使う関数を削除する。辞書は画面が DB に直接書き、ルールの `dictionary` が形と長さを確かめる | **先に** `refactor/dictionary-single-writer` を `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古い画面が呼ぶと「Unknown action」になり、画面が辞書の変更を取り消してしまう）。反映後、ルビ辞書の追加・編集・有効と無効の切り替え・削除ができることと、Apps Script の「実行数」に `Unknown action` が出ていないことを確かめる | |
| `refactor/gas-remove-fetch-sheet` | code.gs | users シートを画面に渡す action（`fetchSheet`）を削除する。ログインのときの利用者の確認は `ensureAdmin` だけで行う | **先に** `refactor/login-check-by-gas` を `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古い画面のオペレーター画面は、ログイン画面の確認の結果が無いとき（開き直しなど）に `fetchSheet` を呼び、失敗すると入れなくなる）。反映後、ログインしてオペレーター画面まで開けることと、Apps Script の「実行数」に `Unknown action` が出ていないことを確かめる | |
| `refactor/lock-reason` | code.gs | 失敗の応答に理由（`reason`）を入れられるようにし、`lockDisplaySchedule` の「ディスプレイがつながっていない」失敗に `reason: "no-display"` を付ける（画面はエラーの日本語の文ではなく、これで分ける） | 順番の制約は無い（画面は `reason` が無い古い GAS でも、しばらくは文で分ける）。反映後、ディスプレイをつながずにテロップ操作へ進み、「ディスプレイがつながっていない」の扱い（競合のダイアログを出さずに進む）になることを確かめる。反映が済んだら、画面の文での判定（`isDisplayUnavailableError` の後半）を消してよい | |
| `perf/gas-cache` | code.gs | 呼ぶたびにしていた処理の結果を、CacheService で使い回す（Firebase のトークンは期限の5分前まで、users シートのメールアドレスの一覧は5分、ログインの確認の結果は同じ idToken で5分まで）。更新の通知（`notifyUpdate`）で鍵を取るのをやめる | GAS を反映すれば効く。順番の制約は無い。users シートから外した人は、最大5分は操作できる（ログインし直したとき・夜間の権限の整理では、使い回さずにシートを読む） | |
| `perf/questions-by-event` | firebase.rules.json | 質問（`questions/normal`）に `token` の索引、質問フォームのリンク（`questionIntake/tokens`）に `eventId` の索引を足す。オペレーター画面は、選んでいるイベントのリンクとその質問だけを、この索引で絞って読む | 反映すれば効く。反映するまでも動くが、索引が無いので、絞り込みのたびに場所の全件が届いて遅い（ブラウザのコンソールに「Using an unspecified index」と出る）。反映後、オペレーター画面でイベントを選び、質問が出ることと、コンソールにこの警告が出ないことを確かめる | |
| `feat/remove-operator-mode` | firebase.rules.json | オペレーターの在席情報（`operatorPresence`）から、テロップ操作なしモードの印 `skipTelop` を消す（モードをなくしたため） | 反映すれば効く。反映するまでも、新しい画面は `skipTelop` を書かないので問題ない | |
| `feat/events-header-actions` | code.gs | `ensureAdmin` が、`SUPER_ADMIN_EMAILS` に載っているか（`isSuperAdmin`）も返すようにする。画面はこれを見て「復元」を権限のある人だけに出す | GAS を反映すれば効く。**反映するまでは、画面に「復元」が誰にも出ない**（古い GAS は `isSuperAdmin` を返さないため。復元は GAS 側でも権限を確かめているので、危険はない） | |
| `feat/gl-privacy-notice` | Firebase ルール | GL 応募の学籍番号（`studentId`）を集めないことにしたので、ルールでも書けないようにする | **先に** このブランチを `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古いフォームが学籍番号を送ると、応募が失敗する）。反映後、Firebase コンソールで `glIntake/applications` に学籍番号の入った応募が残っていれば、その項目を削除する | |
| `feat/remove-participants-mail` | Firebase ルール・code.gs・データ移行 | メール送信と参加者リストを廃止し、質問フォームを日程ごとの共通リンクにする | ① code.gs を反映 → ② PR をマージ → ③ ルールを反映 → ④ C-5 の移行を実行。①〜④の間は、日程の管理画面の「質問フォームのURLをコピー」がルール反映前のため失敗することがある | |
| `fix/security-hardening` | Firebase ルール・code.gs・設定 | 権限と入力の検証を強化する（詳細は手元の TODO.md の S2〜S9） | ① code.gs を反映 → ② C-4 のスクリプトプロパティとトリガーを設定 → ③ PR をマージ → ④ ルールを反映。反映後、オペレーター画面で日程を設定したとき、ディスプレイに質問が表示されることを確認する | |
| `refactor/schedule-conflict` | code.gs | `lockDisplaySchedule_` に排他制御（`LockService`）と、比較して一致したときだけ書き換える仕組み（`expectedScheduleKey`）を追加する。旧画面とも互換性あり | **先に** GAS を反映してから PR をマージする（逆の順でも壊れないが、GAS の反映までは「他人の割り当てに切り替える」が失敗する） | |
| `chore/gas-remove-status-actions` | code.gs | 使われなくなった `updateStatus`・`batchUpdateStatus` を削除する（画面は `refactor/operator-drop-status-api` で呼ぶのをやめた） | **先に** `refactor/operator-drop-status-api` を `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古い画面が呼ぶと「Unknown action」のエラーになる。fire-and-forget なので画面の操作は止まらない） | |
| `chore/gas-remove-unused` | code.gs | 使われていない関数（`migrateLegacyPaths_` とその action、`include_` など）を削除する | GAS を反映すれば効く。順番の制約は無い | |
| `fix/gas-edit-pickup` | code.gs | 使われなくなった `editQuestion`（質問文の編集）を削除する。Pick Up Question では必ず失敗していた（画面は `fix/remove-edit-question-call` で呼ぶのをやめた） | **先に** `fix/remove-edit-question-call` を `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古い画面が呼ぶと「未知の action」のエラーになる。fire-and-forget なので画面の操作は止まらない） | |
| `chore/gas-remove-selecting-actions` | code.gs | 使われなくなった `updateSelectingStatus`・`clearSelectingStatus` を削除する（画面は #734 で呼ぶのをやめた） | **先に** #734 を `main` にマージし、GitHub Pages のデプロイ完了を確認すること（古い画面が呼ぶと「未知の action」のエラーになる。fire-and-forget なので画面の操作は止まらない） | |
| `fix/rules-tighten` | Firebase ルール | 読み取り・書き込みの範囲と入力の上限を見直す（詳細は手元の TODO.md の S10〜S14） | ほかのルールの変更と一緒に反映すればよい（画面側の変更は不要。必要な読み書きが通ることは `npm run test:rules` で確認済み） | |
| `chore/gas-cleanup-flat-status` | code.gs・データの削除 | 日程を挟まない古い質問の状態（`questionStatus/{eventId}/{uid}`）を削除する関数を追加する | code.gs を反映したあとで、C-6 の手順を1回だけ実行する（C-5 の移行より後） | |
| `chore/gas-remove-display-session` | code.gs | 使われていないディスプレイのセッション処理（`beginDisplaySession`・`heartbeatDisplaySession`・`endDisplaySession`）を削除する。匿名アカウントで呼べる GAS のアクションが無くなる（`display.html` は GAS を呼ばず、Firebase に直接書き込んでいる） | GAS を反映すれば効く。順番の制約は無い | |
| `fix/gas-question-status` | code.gs | 質問の状態を更新する GAS の処理（`updateStatus`・`batchUpdateStatus`・質問文の編集）が、通常質問について日程を挟まない場所（`questionStatus/{eventId}/{uid}`）を見ていたのを、オペレーター画面と同じ `questionStatus/{eventId}/{scheduleId}/{uid}` に直す。`batchUpdateStatus` の引数のずれも直す | GAS を反映すれば効く。画面の変更は無いので順番の制約は無い | |
| `fix/multi-display-assignment` | code.gs | ディスプレイが2台以上あるとき、日程の設定で「現在の割り当て」を `activeSchedule` から読むようにする（再接続したディスプレイのセッションが先に並ぶと、誤って競合になり、承認し直しもできなかった）。ローテーションの保存・解除も日程の設定と同じ排他制御の中で行う | GAS を反映すれば効く。画面の変更は無いので順番の制約は無い。反映後、ディスプレイを2台つないで1台を再読み込みし、オペレーター画面のバナーの「固定」で承認し直せることを確認する | |
| `fix/gl-intake-period` | Firebase ルール | GL 応募の受付期間（`glIntake/events/$eventId/startAt`・`endAt`）を数値で保存し、ログインしていない応募者が書き込むときに、受付期間内かをルールで確かめる | ① PR をマージ → ② ルールを反映 → ③ GL の募集を使うイベントごとに、管理画面の「GL」で募集設定を開いて **保存** し直す（保存済みの文字列の日時が数値に変わる。保存し直すまでは、そのイベントの期間はルールで確かめられない）。①〜②の間は、本番のルールが数値を受け付けないため **募集設定の保存が失敗する** | |
| `fix/participants-read-rules` | Firebase ルール | 参加者データ（`questionIntake/participants/$eventId/$scheduleId` と `$participantId`）の `".read": true` を削除し、ログインしていない人が電話番号・メールアドレス・トークンなどを読めないようにする | **先に** このブランチを `main` にマージし、GitHub Pages のデプロイ完了を確認すること（質問フォームが名前だけを読む形に変わっている必要がある） | |
| `gas/remove-event-acl` | code.gs | イベント単位の権限（スクリプトプロパティ `EVENT_OPERATOR_ACL`）の処理を消す。users シートのオペレーターは、どのイベントも操作できる（今の本番と同じ。本番ではこのプロパティを設定していない） | GAS を反映すれば効く（画面の変更は無い） | |
| `gas/migrate-legacy-data` | code.gs・データの変換 | 古い形のデータ（学部・GL の班と日程と割り当て・表示中の質問）を今の形に変え、名残（古い形のディスプレイの承認・応募の学籍番号など）を消す関数を追加する | code.gs を反映したあとで、C-7 の手順を1回だけ実行する（C-5・C-6 より後）。古い形を読む画面の処理を消す PR は、これを実行してからマージする | |
| `refactor/drop-legacy-readers`（#941 を #943 で元に戻し、#944 で入れ直す） | 画面・Firebase ルール | 古い形のデータを読む処理と、名残の書き込みをやめ、ルールでも今の形だけを書けるようにする（表示中の質問は uid だけ、日程の下は state・sideTelops・nowShowing だけ、質問フォームのリンクは参加者の項目なし、GL の設定は teams なし、ローテーション・送信エラーの記録・日程の参加者数と班をなくす） | **先に** C-7（`gas/migrate-legacy-data`）を本番で実行してから #944 をマージし、GitHub Pages のデプロイ完了を確認して、**すぐに**ルールを反映する（マージからルールの反映までの間は、新しい質問フォームのリンクを作れない）。反映後、テロップの送出・送出クリア、GL の募集設定の保存、日程を足して「質問フォームのURLをコピー」ができることを確かめる | |
| `gas/remove-rotation-cleanup` | code.gs | 日程の割り当てのたびに、廃止したローテーション（`render/events/{eventId}/rotationAssignments`）を消していた処理をやめる（残っているものは C-7 で消す） | GAS を反映すれば効く。順番の制約は無い | |
| `gas/reset-user-registration` | code.gs・トリガー | 年度（5月1日から）が変わってから最初の実行で、登録フォームの回答に加えて、users シートとフォームの回答のシートの行も消す（以前は5月1日に動いたときだけで、フォームがあると users シートが残っていた）。リセットした年度はスクリプトプロパティ `USER_REGISTRATION_RESET_YEAR` に記録する。すぐにリセットする `resetUserRegistrationNow` を足す | GAS を反映し、C-4 のトリガー `dailyCheckAndResetUserForm` があるか確かめる（無ければ足す）。反映した日はリセットせず、年度を記録するだけ。翌日以降、スクリプトプロパティに `USER_REGISTRATION_RESET_YEAR` ができていることを確かめる | |
| `feat/faculty-kind-by-grade` | 画面・Firebase ルール・code.gs | 学部・研究科に種別（`kind`。学部・大学院（修士）・大学院（博士））を持たせ、GL 応募フォームと内部スタッフのフォームでは学年に合う種別だけを出す。ルールは `glIntake/facultyCatalog` と `glIntake/events/{eventId}/faculties` の各項目に `kind` を許す。code.gs は、C-7 の変換（`migrateLegacyData`）が `kind` を消さないようにする | ルールを緩める変更。**マージしたら、すぐに Actions の Deploy Firebase Rules を承認する**（CI で反映する。承認するまでは、学部・学科設定の保存が失敗する）。反映後、学部・学科設定で研究科のカードを「大学院（修士）」で保存し、GL 応募フォームで学年を「修士1年」にするとその研究科だけが出ることを確かめる。code.gs は C-7 をもう一度実行するときまでに反映すればよい（それまでに実行すると、保存した種別が消える） | |

---

## B. Firebase ルールの反映手順

### B-1. 反映する

1. [Firebase コンソール](https://console.firebase.google.com/) を開き、プロジェクト `subtitle-output-system-9bc14` を選びます。
2. 左メニューの **構築 → Realtime Database** を開き、上部の **ルール** タブを開きます。
3. **反映する前に、今の本番ルールを保存します。**
   - 画面のルールをすべてコピーし、`firebase.rules.backup-YYYYMMDD.json` などの名前で手元に保存します（リポジトリには入れません）。
   - リポジトリの `firebase.rules.json` と本番がもともと違っていた場合に、元に戻せるようにするためです。
4. リポジトリの `firebase.rules.json` の中身をすべてコピーし、エディタの内容を置き換えます。
5. **公開** を押します。エラーが出た場合は公開されないので、エラーの内容を確認します。

> 参考: ルールタブの「ルール プレイグラウンド」を使うと、公開前に「未認証で `questionIntake/participants/<イベントID>/<日程ID>` を読む」といった操作が拒否されるかを試せます。

### B-2. 反映できたか確かめる

ターミナルで、ログインしていない状態で読み取れないことを確認します。`<イベントID>` と `<日程ID>` は、実在するものに置き換えてください。

```sh
curl -s "https://subtitle-output-system-9bc14-default-rtdb.asia-southeast1.firebasedatabase.app/questionIntake/participants/<イベントID>/<日程ID>.json"
# 期待する結果: {"error" : "Permission denied"}
```

続けて、名前だけは読めることを確認します（`<参加者ID>` も実在するものに置き換えます）。

```sh
curl -s "https://subtitle-output-system-9bc14-default-rtdb.asia-southeast1.firebasedatabase.app/questionIntake/participants/<イベントID>/<日程ID>/<参加者ID>/name.json"
# 期待する結果: "参加者の名前"
```

最後に、参加者に配布した質問フォームの URL を開き、名前が表示され、質問を送信できることを確認します。

### B-3. 元に戻す場合

B-1 の手順3で保存したルールを、同じ手順で貼り付けて公開します。

---

## C. code.gs の反映手順

### C-1. 反映する

1. スプレッドシートの **拡張機能 → Apps Script** を開きます（または [script.google.com](https://script.google.com/) から該当のプロジェクトを開きます）。
2. **反映する前に、今の本番コードを保存します。** エディタの `コード.gs`（または `code.gs`）の中身をすべてコピーし、手元に保存します。
3. リポジトリの `code.gs` の中身をすべてコピーし、エディタの内容を置き換えて **保存**（⌘S）します。
4. 右上の **デプロイ → デプロイを管理** を開きます。
5. 今使っているウェブアプリのデプロイを選び、鉛筆アイコン（編集）を押します。
6. **バージョン** で **新バージョン** を選び、説明に PR 番号などを書いて **デプロイ** を押します。

> ⚠️ **「新しいデプロイ」は使わないでください。** 新しいデプロイを作ると URL（`.../macros/s/AKfycb.../exec`）が変わります。画面側は今の URL を直接書いているので、すべての画面が GAS につながらなくなります。必ず「デプロイを管理」から **既存のデプロイを編集** して、新バージョンを選んでください。
>
> 現在の URL は `src/services/gas-url.js` の `GAS_API_URL` に書かれています。デプロイ後も URL がこれと同じであることを確認してください。

### C-2. 反映できたか確かめる

- オペレーター画面にログインし、質問一覧が読み込めることを確認します。
- 変更した `action` を、画面から実際に1回操作して確認します。
- うまく動かない場合は、Apps Script の **実行数** 画面でエラーを確認します。

### C-3. 元に戻す場合

「デプロイを管理」で既存のデプロイを編集し、**バージョン** で1つ前のバージョンを選んでデプロイします。コードを貼り直す必要はありません。

### C-4. スクリプトプロパティとトリガー（一度だけ設定すれば済むもの）

`code.gs` の一部の機能は、Apps Script 側の設定がないと動きません。初めて反映するときに設定してください。

**スクリプトプロパティ `SUPER_ADMIN_EMAILS`**

- 用途: データベース全体を上書きする「復元」（`restoreRealtimeDatabase`）を実行できる人を決めます（以前は「移行」（`migrateLegacyPaths`）も対象でしたが、削除しました）。
- 未設定のままだと、誰も復元を実行できません（バックアップの取得は、これまでどおり users シートの全員ができます）。
- 設定方法: Apps Script エディタ左の **⚙ プロジェクトの設定 → スクリプト プロパティ → スクリプト プロパティを追加** で、プロパティ名に `SUPER_ADMIN_EMAILS`、値にメールアドレスをカンマ区切りで入れます（例: `a@example.com,b@example.com`）。

**時間主導型トリガー `pruneAdmins`**

- 用途: users シートから外した人の管理者権限（`admins/{uid}`）を、毎日削除します。
- 設定方法: Apps Script エディタ左の **⏰ トリガー → トリガーを追加** で、次のように設定します。
  - 実行する関数: `pruneAdmins`
  - イベントのソース: 時間主導型
  - タイプ: 日付ベースのタイマー
  - 時刻: 午前3時〜4時など、誰も使っていない時間帯
- 注意: 初回の実行では、この仕組みより前に付与された権限もいったん削除されます。users シートに載っている人は、次にページを開いたときに自動で付け直されます。作業中の画面では一時的に権限が切れるので、夜間に実行してください。

**時間主導型トリガー `dailyCheckAndResetUserForm`**

- 用途: 年度（5月1日から）が変わってから最初の実行で、利用者の登録をリセットします。登録フォームの回答を消し、users シートとフォームの回答のシートの行を消します（見出しの行は残す。式で作られたシートは消さない）。消したあとは、登録フォームに答え直した人だけがログインできます。
- 設定方法: `pruneAdmins` と同じ手順で、実行する関数を `dailyCheckAndResetUserForm`、日付ベースのタイマーで1日1回にします（`pruneAdmins` より前の時刻、たとえば午前2時〜3時）。
- 初めて動いた日はリセットせず、今の年度をスクリプトプロパティ `USER_REGISTRATION_RESET_YEAR` に記録するだけです。
- 年度の途中でいますぐリセットしたいときは、Apps Script エディタで `resetUserRegistrationNow` を選んで実行します（全員が登録フォームに答え直すまで、誰もログインできなくなります）。

### C-5. 参加者リスト廃止のデータ移行（1回だけ）

`feat/remove-participants-mail` を反映するときに、1回だけ実行します。

- 何をするか:
  - 日程ごとに、質問フォームの共通リンクを用意します。
  - 参加者ごとのリンクから投稿された既存の質問を、同じ日程の共通リンクから投稿されたことにします。
  - 参加者ごとのリンクと、参加者の個人情報（`questionIntake/participants`）を削除します。**元に戻せません。**
- 手順:
  1. Apps Script エディタ上部の関数の選択欄で `migrateToScheduleQuestionLinksDryRun` を選び、**実行** します。何も書き換えずに、移行の件数を「実行ログ」に表示します。
  2. 実行ログの `summary` を確認します（`createdScheduleTokens`: 作る共通リンクの数、`reassignedQuestions`: 付け替える質問の数、`deletedParticipantTokens`: 削除する個別リンクの数、`unresolvableReferences`: 付け替え先の日程が分からない質問の数。0 でなければ、その質問はどの日程にも属さなくなります）。
  3. 問題なければ `migrateToScheduleQuestionLinks` を選んで **実行** します。
  4. もう一度 `migrateToScheduleQuestionLinksDryRun` を実行し、すべての件数が 0 になっていれば完了です。
- 不要になったもの: スプレッドシートの「メール送信ログ」のシートは、もう使われません。不要なら手作業で削除してください。


### C-6. 古い質問の状態の削除（1回だけ）

`chore/gas-cleanup-flat-status` を反映したあとで、1回だけ実行します（C-5 の移行より後に実行してください）。

- 何をするか:
  - 質問の状態は `questionStatus/{イベントID}/{日程ID}/{質問のUID}` に置きます（オペレーター画面が読むのはここだけです）。
  - 以前は、日程を挟まない `questionStatus/{イベントID}/{質問のUID}` にも書いていたため、どこからも読まれないデータが残っています。これを削除します。
  - 日程ごとの状態（オペレーター画面が使うもの）は消しません。
- 手順:
  1. Apps Script エディタ上部の関数の選択欄で `cleanupFlatQuestionStatusDryRun` を選び、**実行** します。何も書き換えずに、件数を「実行ログ」に表示します。
  2. 実行ログの `summary` を確認します（`deletedFlatRecords`: 削除する古い状態の数、`deletedStrayFields`: 日程のノードに混ざった余分な値の数、`keptScheduleNodes`: 残す日程のノードの数）。
  3. 問題なければ `cleanupFlatQuestionStatus` を選んで **実行** します。
  4. もう一度 `cleanupFlatQuestionStatusDryRun` を実行し、`deletedFlatRecords` と `deletedStrayFields` が 0 になっていれば完了です。


### C-7. 古い形のデータを今の形に変える（1回だけ）

`gas/migrate-legacy-data` を反映したあとで、1回だけ実行します（C-5・C-6 より後に実行してください）。

- 何をするか（変え方は、今の画面が古い形を読むときと同じなので、画面に出るものは変わりません）:
  - 学部の一覧（`glIntake/facultyCatalog` と GL の募集設定）を、今の形（`unitTree`）にします。
  - GL の募集設定の班（`teams` → `defaultTeams`、日程ごとの班）と日程（`scheduleSummary`・`scheduleOptions` → `schedules`）を、今の形にします。
  - GL の割り当てのうち、日程を問わない古い形（`glAssignments/{イベントID}/{応募ID}`）を、日程ごとの形にします。
  - 表示中の質問（`render/events/…/nowShowing`）を、質問の uid だけにします。uid の無い古い形は、名前と質問文から質問を探し、見つからなければ消します。
  - 名残を消します：日程のローテーション、日程の参加者数・班、質問フォームのリンクの空の参加者の項目、送信エラーの記録、応募の学籍番号（#767）、古い形のディスプレイの承認（`screens/approved` の直下で値が `true` のもの。#835）。
- 手順:
  1. Apps Script エディタ上部の関数の選択欄で `migrateLegacyDataDryRun` を選び、**実行** します。何も書き換えずに、件数を「実行ログ」に表示します。
  2. 実行ログの `summary` を確認します（`converted…`: 今の形に変えるものの数、`cleared…`・`removed…`: 消すものの数）。
  3. 問題なければ `migrateLegacyData` を選んで **実行** します。
  4. もう一度 `migrateLegacyDataDryRun` を実行し、すべての件数が 0 になっていれば完了です。


### C-8. 残っている名残を探す（反映がすべて済んだあと、任意）

C-7 と #944（古い形を読む処理をやめる）・ルールの反映が済んだあとに、本番のデータに名残が残っていないかを確かめます。何も書き換えません。

- 手順:
  1. Firebase コンソールの Realtime Database で、右上の「︙」→「JSON をエクスポート」を選び、全データを書き出します（元に戻すとき用にも、このファイルは残しておく）。
  2. リポジトリのフォルダで、次を実行します。
     ```sh
     node tools/rtdb/check-export.mjs firebase.rules.json <書き出した JSON のパス>
     ```
  3. 「不要な可能性があるものは見つかりませんでした。」と出れば完了です。
- 結果の読み方:
  - **C-7 で消えるはずのもの**: C-7 を実行していないか、実行したあとに古い画面が書いたものです。`migrateLegacyDataDryRun` → `migrateLegacyData` をもう一度実行し、手順1からやり直します。
  - **ルールに無いもの**: 今のルールでは書けない場所・項目で、ルールを厳しくする前に書かれたものです。今の画面と GAS は読みません。消すときは、管理画面の「バックアップ」と手順1の JSON を残してから Firebase コンソールで消し、テロップの送出・GL 応募フォーム・質問フォームが動くことを確かめます。

---

## D. 反映の順番の考え方

画面（GitHub Pages）、ルール、GAS は別々のタイミングで反映されます。**反映の途中でも、本番が壊れない順番** で反映します。

| 変更の種類 | 順番 |
| --- | --- |
| ルールを **厳しく** する（読み書きを禁止する） | 先に画面を直してデプロイ → その後でルール |
| ルールを **緩める**（新しいパスを許可する） | 先にルール → その後で画面 |
| GAS に新しい `action` を追加する | 先に GAS → その後で画面 |
| GAS の `action` を削除する、または入出力の形を変える | 先に画面（新旧どちらの形にも対応させる） → GAS → 画面から旧形式への対応を削除 |
