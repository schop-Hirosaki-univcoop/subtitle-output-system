# Firebase ルールと GAS の反映を CI に組み込む手順

`firebase.rules.json` と `code.gs` は、今は手作業で反映しています（[手動デプロイ チェックリスト](./manual-deploy-checklist.md)）。
このドキュメントは、それを GitHub Actions で反映するための準備と、組み込みの手順をまとめたものです。

> **始める前に**: 年明けの最初の反映は、チェックリストのとおり **手作業で1回** 行い、本番で動くことを確かめてから始めてください。
> CI に切り替えると、反映の失敗が「CI の設定の誤り」なのか「コードの誤り」なのか、見分けにくくなるためです。

---

## 目次

- [0. 全体像](#0-全体像)
- [1. 共通の準備：承認してから反映する仕組み](#1-共通の準備承認してから反映する仕組み)
- [2. Firebase ルール](#2-firebase-ルール)
- [3. GAS（code.gs）](#3-gascodegs)
- [4. 切り替えたあとにやること](#4-切り替えたあとにやること)
- [5. うまくいかないとき](#5-うまくいかないとき)

---

## 0. 全体像

| 対象 | 使う道具 | GitHub に預ける鍵 | 自動にならないもの |
| --- | --- | --- | --- |
| Firebase ルール | `firebase-tools`（`firebase deploy --only database`） | サービスアカウントの鍵（JSON） | なし |
| GAS | `clasp`（`clasp push` と `clasp deploy`） | `clasp login` で作る認証情報（`.clasprc.json`） | スクリプトプロパティ、トリガー、一度だけ実行する関数（データ移行など） |

- どちらも **main にマージされたあと、あなたが GitHub 上で「承認」を押したときだけ** 反映します（1章）。
- ルールのテスト（`rules-test.yml`）が成功していないと、ルールは反映しません。
- **預ける鍵は、本番を書き換えられる強い権限を持ちます。** 漏れたと思ったら、すぐに5章の「鍵を無効にする」を行ってください。

### あなたにやってもらうことと、Claude ができること

- **あなたにやってもらうこと**: Google Cloud・Apps Script・GitHub の設定画面での操作（鍵の作成、ログイン、Secrets への登録、承認者の設定）。鍵や認証情報は、Claude が代わりに作ったり入力したりできません。
- **Claude ができること**: ワークフローのファイル（`.github/workflows/*.yml`）、`.claspignore`、`appsscript.json` をリポジトリに追加する PR の作成。

---

## 1. 共通の準備：承認してから反映する仕組み

GitHub の **Environment**（環境）を作り、反映の前に承認が必要になるようにします。

1. GitHub のリポジトリで **Settings → Environments → New environment** を開きます。
2. 名前を `production-backend` にして作成します。
3. **Deployment protection rules** の **Required reviewers** にチェックを入れ、自分（と、承認してよい人）を追加して **Save protection rules** を押します。
4. 同じ画面の **Deployment branches and tags** で **Selected branches and tags** を選び、`main` だけを追加します。

これで、`environment: production-backend` を指定したジョブは、main からの実行で、かつ承認されたときだけ動きます。
2章・3章の鍵は、この Environment の **Environment secrets** に登録します（リポジトリ全体の Secrets ではなく）。

---

## 2. Firebase ルール

### 2-1. サービスアカウントと鍵を作る

1. [Google Cloud コンソール](https://console.cloud.google.com/) を開き、プロジェクト `subtitle-output-system-9bc14` を選びます。
2. **IAM と管理 → サービス アカウント → サービス アカウントを作成** を開きます。
   - 名前: `github-actions-rules`（任意）
   - 説明: `GitHub Actions から Realtime Database のルールを反映する`
3. **ロール** に **Firebase Realtime Database 管理者**（`roles/firebasedatabase.admin`）を付けて **完了** を押します。
   - 「Firebase 管理者」「オーナー」などの広いロールは付けないでください。
4. 作ったサービスアカウントを開き、**鍵 → 鍵を追加 → 新しい鍵を作成 → JSON** を選びます。JSON ファイルがダウンロードされます。

### 2-2. GitHub に登録する

1. **Settings → Environments → production-backend → Environment secrets → Add environment secret** を開きます。
2. 名前を `FIREBASE_SERVICE_ACCOUNT` にし、ダウンロードした JSON ファイルの中身をすべて貼り付けて保存します。
3. **ダウンロードした JSON ファイルは削除してください。** 手元に残す必要はありません（作り直せます）。

### 2-3. ワークフローを追加する

`.github/workflows/deploy-rules.yml` を追加します（Claude に頼めば PR を作ります）。

```yaml
name: Deploy Firebase Rules

on:
  push:
    branches:
      - main
    paths:
      - firebase.rules.json
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: deploy-rules
  cancel-in-progress: false

jobs:
  test:
    # rules-test.yml と同じ内容。テストが成功しないと反映しない
    uses: ./.github/workflows/rules-test.yml

  deploy:
    needs: test
    runs-on: ubuntu-latest
    environment: production-backend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"
      - run: npm ci
      - name: Write service account key
        env:
          FIREBASE_SERVICE_ACCOUNT: ${{ secrets.FIREBASE_SERVICE_ACCOUNT }}
        run: printf '%s' "$FIREBASE_SERVICE_ACCOUNT" > "$RUNNER_TEMP/sa.json"
      - name: Deploy rules
        env:
          GOOGLE_APPLICATION_CREDENTIALS: ${{ runner.temp }}/sa.json
        run: npx firebase deploy --only database --project subtitle-output-system-9bc14 --non-interactive
      - name: Remove key
        if: always()
        run: rm -f "$RUNNER_TEMP/sa.json"
```

あわせて、`rules-test.yml` の `on:` に `workflow_call:` を1行追加します（ほかのワークフローから呼べるようにするため）。

### 2-4. 初回の確認

1. `firebase.rules.json` を変える PR をマージすると、Actions に **Deploy Firebase Rules** が現れ、テストのあと **Waiting for review** で止まります。
2. **Review deployments → production-backend にチェック → Approve and deploy** を押します。
3. 成功したら、[Firebase コンソール](https://console.firebase.google.com/) の **Realtime Database → ルール** を開き、内容がリポジトリと同じになっていることを確かめます（ルールの画面の「履歴」にも記録が残ります）。
4. [チェックリストの B-2 節](./manual-deploy-checklist.md#b-2-反映できたか確かめる) の確認を行います。

### 2-5. 元に戻すとき

- **早く戻したい**: Firebase コンソールのルールの画面で、履歴から前の版を選んで戻します。
- **リポジトリと合わせて戻す**: 原因の PR を `git revert` する PR を作ってマージし、承認します。

---

## 3. GAS（code.gs）

GAS の反映には Google 公式の `clasp` を使います。`clasp` はサービスアカウントで動かせないため、**Google アカウントでログインした認証情報** を GitHub に預けます。

### 3-1. どのアカウントで預けるか決める

- **おすすめ**: GAS の反映専用の Google アカウントを作り、Apps Script のプロジェクトに **編集者** として追加して、そのアカウントでログインします。漏れたときの被害を、このプロジェクトだけに抑えられます。
- 自分のアカウントで預けることもできますが、その場合、漏れると **自分のアカウントの Apps Script とドライブのファイル** を操作されるおそれがあります。

### 3-2. Apps Script API を有効にする

1. 3-1 で決めたアカウントで https://script.google.com/home/usersettings を開きます。
2. **Google Apps Script API** を **オン** にします。

### 3-3. 本番の設定値を調べる

Apps Script エディタで本番のプロジェクトを開き、次の3つを控えます。

| 値 | 場所 | 使い道 |
| --- | --- | --- |
| スクリプト ID | 左の歯車（**プロジェクトの設定**）→ **ID** | GitHub の Secrets に登録する |
| デプロイ ID | **デプロイ → デプロイを管理** → 本番のデプロイ（`AKfy…` で始まる ID） | GitHub の Secrets に登録する。画面が呼んでいる URL（`scripts/operator/constants.js`）の `/s/` と `/exec` の間と同じ値のはず |
| マニフェスト（`appsscript.json`） | **プロジェクトの設定** → **「appsscript.json」マニフェスト ファイルをエディタで表示する** をオン → 左のファイル一覧に出る `appsscript.json` の中身 | リポジトリに追加する（Claude に渡してください） |

> **マニフェストは必ず本番からコピーしてください。** `clasp push` はマニフェストも上書きします。中の `webapp`（実行するユーザー、アクセスできるユーザー）や `oauthScopes` が本番と違うと、GAS の動き方や権限が変わってしまいます。

### 3-4. clasp でログインして、認証情報を作る

自分の Mac のターミナルで実行します（3-1 のアカウントでログインします）。

```sh
npx @google/clasp@3 login
```

ブラウザが開くので、許可します。終わると `~/.clasprc.json` ができます。

### 3-5. GitHub に登録する

**Settings → Environments → production-backend → Environment secrets** に、次の3つを登録します。

| 名前 | 値 |
| --- | --- |
| `CLASPRC_JSON` | `~/.clasprc.json` の中身すべて（`cat ~/.clasprc.json` で表示してコピー） |
| `GAS_SCRIPT_ID` | 3-3 のスクリプト ID |
| `GAS_DEPLOYMENT_ID` | 3-3 のデプロイ ID |

登録したら、手元の認証情報は `npx @google/clasp@3 logout` で消してかまいません（GitHub に登録したものは引き続き使えます）。

### 3-6. リポジトリに追加するもの

次の3つを追加します（Claude に頼めば PR を作ります。`appsscript.json` の中身は 3-3 で控えたものを渡してください）。

**`appsscript.json`**（3-3 でコピーした本番のマニフェスト）

**`.claspignore`**（`code.gs` とマニフェスト以外を送らないようにする）

```text
**/**
!code.gs
!appsscript.json
```

> `clasp push` は、Apps Script のプロジェクトの中身を **まるごと置き換えます**。本番に `code.gs` 以外のファイル（HTML など）があると消えてしまうので、3-3 でファイル一覧を確かめ、ほかのファイルがあれば先に Claude に伝えてください。
> また、Apps Script 上のファイル名は `code` になります（今の名前が `コード` などでも、動作は変わりません）。

**`.github/workflows/deploy-gas.yml`**

```yaml
name: Deploy GAS

on:
  push:
    branches:
      - main
    paths:
      - code.gs
      - appsscript.json
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: deploy-gas
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production-backend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Write clasp credentials and project file
        env:
          CLASPRC_JSON: ${{ secrets.CLASPRC_JSON }}
          GAS_SCRIPT_ID: ${{ secrets.GAS_SCRIPT_ID }}
        run: |
          printf '%s' "$CLASPRC_JSON" > "$HOME/.clasprc.json"
          printf '{"scriptId":"%s","rootDir":"."}' "$GAS_SCRIPT_ID" > .clasp.json
      - name: Push code.gs
        run: npx @google/clasp@3 push --force
      - name: Update the existing deployment (URL stays the same)
        env:
          GAS_DEPLOYMENT_ID: ${{ secrets.GAS_DEPLOYMENT_ID }}
        run: npx @google/clasp@3 deploy --deploymentId "$GAS_DEPLOYMENT_ID" --description "GitHub ${GITHUB_SHA::7}"
      - name: Remove credentials
        if: always()
        run: rm -f "$HOME/.clasprc.json" .clasp.json
```

- `clasp deploy --deploymentId` は、新しいバージョンを作り、**今のデプロイをそのバージョンに切り替えます**。URL は変わりません（手作業の「デプロイを管理 → 編集 → 新バージョン」と同じです）。
- **新しいデプロイを作ってはいけません**（URL が変わり、画面から呼べなくなります）。`--deploymentId` を必ず付けます。

### 3-7. 初回の確認

1. `code.gs` を変える PR をマージすると、Actions に **Deploy GAS** が現れ、**Waiting for review** で止まります。承認します。
2. 成功したら、Apps Script エディタで次を確かめます。
   - エディタの `code` の中身が、リポジトリの `code.gs` と同じ
   - **デプロイ → デプロイを管理** で、本番のデプロイのバージョンが新しくなり、説明に `GitHub` とコミットの短い ID が入っている
3. [チェックリストの C-2 節](./manual-deploy-checklist.md) の確認を行います（オペレーター画面にログインできる、など）。

### 3-8. 元に戻すとき

- **早く戻したい**: Apps Script の **デプロイ → デプロイを管理 → 編集** で、前のバージョンを選び直します。URL は変わりません。
- **リポジトリと合わせて戻す**: 原因の PR を `git revert` する PR を作ってマージし、承認します。

### 3-9. CI では行わないこと（手作業のまま）

- スクリプトプロパティ（`SUPER_ADMIN_EMAILS`、`FIREBASE_DB_URL` など）の追加・変更
- 時間主導型トリガー（`pruneAdmins` など）の追加・変更
- 一度だけ実行する関数（`migrateToScheduleQuestionLinks`、`cleanupFlatQuestionStatus` など）

これらが必要な PR では、これまでどおり [チェックリスト](./manual-deploy-checklist.md) の A 表に行を追加し、手作業の内容を書きます。

---

## 4. 切り替えたあとにやること

- [チェックリスト](./manual-deploy-checklist.md) の冒頭と B 節・C 節に、「通常の反映は CI で行う。手作業の手順は CI が使えないときの予備」と書き足します。
- A 表（未反映の変更一覧）は、3-9 の手作業が必要な変更だけを書くように運用を変えます。
- 反映の順番（チェックリストの D 節）に制約がある変更では、**承認する順番** で調整します。例: 「先に GAS、その後でルール」なら、Deploy GAS を先に承認し、成功してから Deploy Firebase Rules を承認します。
- `code.gs` の分割（TODO の5節）は、CI に切り替えたあとなら手間が増えません。分割したら `.claspignore` に新しいファイルを追加します。

---

## 5. うまくいかないとき

| 症状 | 考えられる原因と対処 |
| --- | --- |
| Firebase: `HTTP Error: 403` / `PERMISSION_DENIED` | サービスアカウントのロールが足りません。2-1 のロールが付いているか確かめます。API の確認で失敗している場合は、**Service Usage ユーザー**（`roles/serviceusage.serviceUsageConsumer`）も追加します |
| Firebase: ルールの読み込みエラー | ルールの式の誤りです。`rules-test.yml` でも同じエラーが出るはずなので、そちらで直します |
| GAS: `User has not enabled the Apps Script API` | 3-2 を、`CLASPRC_JSON` を作ったアカウントで行っていません |
| GAS: `invalid_grant` / 認証エラー | 預けた認証情報が無効になっています（パスワード変更、長期間の未使用、アカウントでの取り消しなど）。3-4・3-5 をやり直します |
| GAS: デプロイ後に画面から呼べない | 新しいデプロイを作ってしまった、またはマニフェストの `webapp` が本番と違います。3-8 で前のバージョンに戻し、`GAS_DEPLOYMENT_ID` と `appsscript.json` を確かめます |

### 鍵を無効にする（漏れた・不要になったとき）

- **Firebase**: Google Cloud コンソールで、サービスアカウントの **鍵** タブから該当の鍵を削除します。GitHub の `FIREBASE_SERVICE_ACCOUNT` も削除します。
- **GAS**: 3-1 のアカウントで https://myaccount.google.com/permissions を開き、**clasp** のアクセス権を削除します。GitHub の `CLASPRC_JSON` も削除します。
