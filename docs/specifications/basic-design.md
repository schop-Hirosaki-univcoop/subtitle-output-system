# 基本設計書

## 1. システム構成

### 1.1 アーキテクチャ概要

本システムは、Firebase Realtime Database をバックエンドとして使用する、クライアントサイドレンダリング型の Web アプリケーションです。

```
┌─────────────────┐
│   参加者        │
│ (質問投稿)      │
└────────┬────────┘
         │
┌────────▼────────────────────────────────────────┐
│         Firebase Realtime Database              │
│  ┌──────────────────────────────────────────┐  │
│  │  questions/normal, questions/pickup      │  │
│  │  questionIntake/events, schedules        │  │
│  │  questionIntake/scheduleTokens, tokens   │  │
│  │  render/events/{eventId}/{scheduleId}    │  │
│  │  glIntake/events, applications           │  │
│  └──────────────────────────────────────────┘  │
└────────┬────────────────────────────────────────┘
         │
    ┌────┴────┬──────────────┬────────────┐
    │         │              │            │
┌───▼───┐ ┌──▼──────┐  ┌───▼────┐  ┌───▼─────┐
│参加者 │ │オペレ   │  │ディス  │  │Google   │
│フォーム│ │ーター   │  │プレイ  │  │Apps     │
│       │ │画面     │  │        │  │Script   │
└───────┘ └─────────┘  └────────┘  └─────────┘
```

### 1.2 技術スタック

#### フロントエンド

- **言語**: JavaScript（ES Modules）
- **フレームワーク**: Vue 3（ディスプレイ以外の画面。状態は `reactive` のモジュール、Pinia・vue-router は使わない）。ディスプレイ（`display.html`）は Vue を使わない（OBS のブラウザソースで動かすため。[ディスプレイの決まり](../standards/display-rules.md)）
- **スタイリング**: CSS。部品の見た目は部品の `<style scoped>`、全体に共通するものは `style.css`（[CSS のルール](../standards/css-rules.md)・[デザインの基準](../standards/design-tokens.md)）
- **ビルドツール**: Vite（ページごとの入口を持つ複数ページの構成。`vite.config.js`）
- **テスト**: `node --test`（`npm test`）。Firebase のルールはエミュレーターで確かめる（`npm run test:rules`）

#### バックエンド

- **データベース**: Firebase Realtime Database
- **認証**: Firebase Authentication（Google アカウント。ディスプレイは匿名）
- **補助処理**: Google Apps Script (GAS)（利用できるアカウントかの確認、ディスプレイの日程の設定、操作ログ、バックアップと復元）

#### ホスティング

- **静的ホスティング**: GitHub Pages（`main` にマージすると GitHub Actions がビルドして公開する。`.github/workflows/deploy.yml`）
- `firebase.rules.json` と `code.gs` は自動では反映されない（[手動デプロイ チェックリスト](../manual-deploy-checklist.md)）

### 1.3 ディレクトリ構造

置き場所の決まりは [Vue の作りの決まり](../standards/vue-architecture.md) にまとめている。

```
/
├── index.html              # トップページ（アクセス案内）
├── 404.html                # 見つからないときのページ
├── login.html              # ログイン
├── operator.html           # イベント管理とテロップ操作（1つの画面）
├── question-form.html      # 質問フォーム
├── gl-form.html            # GL 応募フォーム
├── display.html            # テロップ表示（OBS のブラウザソース）
├── display2.html           # テロップ表示の質問拡大版（左 60% に質問、右はカメラのワイプ）
├── display.css             # ディスプレイの見た目（display2.css は質問拡大版の差分）
├── src/
│   ├── main-*.js           # 画面ごとの入口（createApp とマウント）
│   ├── components/         # Vue の部品（events/・operator/・common/ など）
│   ├── composables/        # 部品から使う、状態と操作のひとまとまり（use…）
│   ├── events/             # events の画面の状態（…-state.js）と動き（flow.js・gl-panel.js など）
│   ├── operator/           # テロップ操作の状態と動き（telop.js から始まる）
│   ├── login/              # ログイン画面
│   ├── services/           # Firebase と GAS の読み書き・購読（firebase/ に SDK の入口と接続設定）
│   ├── lib/                # Vue にも DOM にも Firebase にも依存しない関数（パス・日付・文字など。ディスプレイも読む）
│   └── shared/             # 画面をまたいで使う Vue の部品の状態
├── scripts/display/        # ディスプレイ（Vue を使わない）
├── style.css               # 全体に共通する見た目（変数・リセット・共通の部品）
├── question-form.css       # フォームのページに共通する見た目
├── assets/                 # 静的リソース（フォント・favicon）
├── tests/                  # npm test のテスト（rules/ はルールのテスト）
├── tools/                  # 手元の確認環境（local/）・CSS のルールの道具（css-rules/）
├── firebase.rules.json     # Firebase Security Rules
└── code.gs                 # Google Apps Script
```

## 2. データベース設計

### 2.1 Firebase Realtime Database 構造

#### 2.1.1 質問関連データ

```
questions/
├── normal/
│   └── {uid}/
│       ├── uid: string
│       ├── token: string
│       ├── name: string          # ラジオネーム
│       ├── question: string      # 質問本文
│       ├── genre: string         # ジャンル
│       ├── ts: number            # タイムスタンプ
│       ├── updatedAt: number
│       ├── type: "normal"
│       └── questionLength: number
└── pickup/
    └── {uid}/
        ├── uid: string
        ├── name: string
        ├── question: string
        ├── genre: string
        ├── pickup: boolean
        ├── type: "pickup"
        ├── ts: number
        └── updatedAt: number
```

#### 2.1.2 質問受付関連データ

```
questionIntake/
├── events/
│   └── {eventId}/
│       ├── name: string
│       ├── createdAt: number
│       └── updatedAt: number
├── schedules/
│   └── {eventId}/
│       └── {scheduleId}/
│           ├── label: string
│           ├── date: string
│           ├── location: string
│           ├── startAt: string
│           ├── endAt: string
│           ├── participantCount: number
│           ├── createdAt: number
│           └── updatedAt: number
├── scheduleTokens/
│   └── {eventId}/
│       └── {scheduleId}: string   # 日程ごとの質問フォームのリンクの token
├── tokens/
│   └── {token}/
│       ├── eventId: string
│       ├── scheduleId: string
│       ├── participantId: string
│       ├── groupNumber: string
│       ├── expiresAt: number
│       ├── revoked: boolean
│       └── ...
├── submissions/
│   └── {token}/
│       └── {submissionId}/
│           ├── token: string
│           ├── radioName: string
│           ├── question: string
│           ├── questionLength: number
│           ├── genre: string
│           ├── submittedAt: number
│           └── ...
└── submissionErrors/
    └── [任意のデータ構造]
```

#### 2.1.3 表示制御関連データ

```
render/
├── events/
│   └── {eventId}/
│       ├── sessions/
│       │   └── {uid}/
│       │       ├── uid: string
│       │       ├── sessionId: string
│       │       ├── status: "active" | "expired" | "ended"
│       │       ├── eventId: string
│       │       ├── scheduleId: string
│       │       ├── assignment: {
│       │       │     eventId: string
│       │       │     scheduleId: string
│       │       │   }
│       │       └── ...
│       └── {scheduleId}/
│           ├── state/
│           │   ├── phase: "visible" | "hidden" | "showing" | "hiding" | "error"
│           │   ├── nowShowing: {
│           │   │     uid: string
│           │   │   }
│           │   └── updatedAt: number
│           ├── nowShowing/
│           │   ├── uid: string
│           │   └── ...
│           └── sideTelops/
│               └── right/
│                   ├── items: string[]
│                   └── activeIndex: number
└── displayPresence/
    └── {uid}/
        ├── uid: string
        ├── sessionId: string
        ├── eventId: string
        ├── scheduleId: string
        ├── status: "active" | "pending"
        └── ...
```

#### 2.1.4 GL 応募関連データ

```
glIntake/
├── events/
│   └── {eventId}/
│       ├── eventId: string
│       ├── slug: string
│       ├── faculties: [...]
│       ├── teams: string[]
│       ├── schedules: {...}
│       └── ...
└── applications/
    └── {eventId}/
        └── {applicationId}/
            ├── name: string
            ├── email: string
            ├── faculty: string
            ├── department: string
            ├── shifts: { [scheduleId]: boolean }
            ├── eventId: string
            ├── slug: string
            └── ...
```

#### 2.1.5 その他のデータ

```
questionStatus/
└── {eventId}/
    └── {uid}/
        ├── answered: boolean
        ├── selecting: boolean
        └── updatedAt: number

dictionary/
└── {index}/
    ├── term: string
    ├── ruby: string
    └── enabled: boolean

logs/
└── history/
    └── {logId}/
        ├── timestamp: number
        ├── User: string
        ├── Action: string
        ├── Details: string
        └── ...

admins/
└── {uid}: true

operatorPresence/
└── {eventId}/
    └── {sessionId}/
        ├── uid: string
        ├── eventId: string
        ├── scheduleId: string
        └── ...

operatorPresenceConsensus/
└── {eventId}/
    ├── conflictSignature: string
    ├── scheduleKey: string
    ├── scheduleId: string
    ├── scheduleLabel: string
    ├── scheduleRange: string
    ├── status: "pending" | "resolved"
    ├── requestedByUid: string
    ├── requestedByDisplayName: string
    ├── requestedBySessionId: string
    ├── requestedAt: number
    ├── resolvedByUid: string
    ├── resolvedByDisplayName: string
    ├── resolvedBySessionId: string
    ├── resolvedAt: number
    └── updatedAt: number

signals/
└── {signal}/
    └── [任意のデータ構造]

operatorChat/
├── messages/
│   └── {messageId}/
│       ├── uid: string
│       ├── displayName: string
│       ├── email: string
│       ├── message: string
│       ├── timestamp: number
│       └── replyTo: {
│             id: string
│             message: string
│             author: string
│           }
└── reads/
    └── {uid}/
        ├── lastReadMessageId: string
        ├── lastReadMessageTimestamp: number
        └── updatedAt: number
```

### 2.2 データ正規化

- **質問データ**: `questions/normal/{uid}` と `questions/pickup/{uid}` で分離
- **表示データ**: `render/events/{eventId}/{scheduleId}/nowShowing` には `uid` のみ保存し、実際の質問内容は `questions` から参照
- **質問フォームのリンク**: 日程ごとに1つ。`questionIntake/scheduleTokens/{eventId}/{scheduleId}` に token を置き、内容は `questionIntake/tokens/{token}` で一元管理
- **質問の状態**: `questionStatus/{eventId}/{scheduleId}/{uid}` に置く（状態が無い質問は未回答として扱う）
- **参加者の個人情報**: 保持しない（参加者リストは廃止）

## 3. 認証・認可設計

### 3.1 認証方式

#### 3.1.1 オペレーター認証

- **方式**: Firebase Authentication + Google OAuth
- **フロー**:
  1. `login.html` で Google アカウントでログイン
  2. 管理者権限の確認（プリフライト認証）
  3. 認証情報を `sessionStorage` に保存（画面間引き継ぎ）
  4. `operator.html` で認証情報を復元

#### 3.1.2 ディスプレイ認証

- **方式**: Firebase Authentication Anonymous
- **フロー**:
  1. `display.html` で匿名認証
  2. セッションを作成（`render/events/{eventId}/sessions/{uid}`）。表示URLの合言葉（`key`）をセッションに入れる。ルールは、イベントの合言葉（`displayKeys/{eventId}`。オペレーターだけが読み書き）と合うセッションだけを受け付ける
  3. ハートビートでセッション維持（20 秒間隔）
  4. オペレーターが日程を設定すると、GAS が合言葉の合う有効なセッションを、そのイベントについて承認する（`screens/approved/{eventId}/{uid}`。設定するたびに入れ替える）。承認されたディスプレイは、そのイベントの表示状態を書け、そのイベントの質問を読める

#### 3.1.3 参加者アクセス

- **方式**: トークンベース認証
- **フロー**:
  1. 日程ごとに質問フォームのリンク（token を含む共通 URL）を用意する
  2. オペレーターが日程の管理画面で「質問フォームのURLをコピー」し、参加者に配布する
  3. 参加者が URL からアクセス
  4. トークンの有効性をチェックしてフォーム表示

### 3.2 認可設計

#### 3.2.1 Firebase Security Rules

- **質問投稿**: トークンが有効な場合のみ書き込み可能
- **オペレーター操作**: `admins/{uid}` が `true` の場合のみ書き込み可能
- **ディスプレイ操作**: 匿名認証 + そのイベントで承認されている（`screens/approved/{eventId}/{uid}` が `true`）場合のみ、そのイベントの表示状態に書き込み可能
- **質問データ読み取り**: 認証済みユーザーは読み取り可能

## 4. モジュール設計

### 4.1 共通モジュール（src/lib・src/services）

#### 4.1.1 src/services/firebase/config.js

- Firebase 設定の一元管理

#### 4.1.2 ヘッダーとフッター

- 各ページの HTML にそのまま書く（`<header class="op-header">`・`<footer class="site-footer">`）。フッターの年は `vite.config.js` がビルドのときに入れる

#### 4.1.3 src/services/auth-transfer.js

- 認証情報の画面間引き継ぎ（sessionStorage 使用）

#### 4.1.4 src/lib/channel-paths.js

- Firebase パスの生成・解析

### 4.2 フォーム（質問フォーム・GL 応募フォーム）

- 画面：`QuestionForm.vue`・`GlForm.vue`（入口は `src/main-question-form.js`・`src/main-gl-form.js`）
- データベースとのやり取り：`src/services/question-form-api.js`・`question-form-context.js`（リンクの token からイベントと日程を読む）・`question-submission.js`（質問を送る）、`src/services/gl-form-api.js`・`gl-form.js`
- 形を整える関数：`src/lib/question-form-*.js`・`question-submission.js`・`schedule-format.js`・`gl-form-utils.js`

### 4.3 events の画面とテロップ操作（operator.html）

- 1つの Vue のアプリ（`src/components/events/EventsApp.vue`）。テロップ操作の部品もこの中にあり、操作は `src/operator/telop.js` の `telopProvides` で渡す
- events の画面：イベント・日程の選択と確定、GL リスト、学部・学科設定、チャット、印刷など（`src/events/`）
- テロップ操作：質問の一覧と送出（`telop-actions.js`）、扱う日程と購読（`telop-context.js`・`question-streams.js`）、ディスプレイの見張りと日程の固定（`display-monitor.js`・`render-monitor.js`・`display-lock.js`）、ルビ辞書・Pick Up・右サイドテロップ・操作ログ、ログインとログアウト（`telop-session.js`）（`src/operator/`）

### 4.4 ログイン（login.html）

- `src/components/LoginPage.vue`・`src/composables/useLoginFlow.js`。ログインの結果は `src/services/auth-transfer.js` で operator.html に引き継ぐ

### 4.5 テロップ表示（display.html・display2.html・scripts/display/）

- Firebase Realtime Database の `render/events/{eventId}/{scheduleId}/nowShowing` を監視
- 質問データを `questions/normal/{uid}` または `questions/pickup/{uid}` から取得
- ルビ辞書（`dictionary`）を適用して表示
- FLIP アニメーションによるスムーズな切り替え
- display2.html（質問拡大版）は同じスクリプトで動き、`#telop-canvas` の `data-layout="large"` で、質問文の大きさの決め方だけが変わる（`scripts/display/question-fit.js`）

## 5. ユーザーインターフェース設計

### 5.1 デザイン原則

- **ダークテーマ**: オペレーター画面・テロップ表示はダークテーマ
- **画面の幅**: スマホに合わせるのは、トップ・404・質問フォーム・GL 応募フォームだけ（タッチの画面では入力欄・ボタンを押しやすい大きさにする）。events の画面とテロップ操作はパソコンで操作する前提、ディスプレイは OBS の 16:9 の前提
- **アクセシビリティ**: ARIA 属性の適切な使用
- **アニメーション**: CSS transitions/animations による滑らかな動作

### 5.2 コンポーネント設計

#### 5.2.1 共通の部品

- `<header class="op-header">`・`<footer class="site-footer">`：ヘッダーとフッター（各ページの HTML）
- `BaseDialog.vue`：ダイアログの外枠（開閉は `src/events/dialog-state.js`）
- `EntityList.vue`・`EntityActionBar.vue`：一覧と下の操作のバー（イベント・日程・ルビ辞書・Pick Up）
- `.btn`・`.input`・`.module` など、いくつもの部品で使う形は `style.css`

#### 5.2.2 フォームの部品

- `FormField.vue`（見出し・必須・ヒント）・`FormFieldError.vue`・`FormActions.vue`・`PrivacyNotice.vue`
- 入力の確かめ：`src/composables/useFormValidation.js`

## 6. 通信設計

### 6.1 Firebase Realtime Database

- **リアルタイム同期**: `onValue()` によるリアルタイムデータ監視
- **書き込み**: `set()`, `update()`, `remove()` によるデータ操作
- **トランザクション**: 必要な場合のみ使用

### 6.2 Google Apps Script (GAS)

- **呼ぶ所**: `src/services/gas-api.js` の `gasApi`（1つだけ。URL は `src/services/gas-url.js`）
- **エンドポイント**: HTTPS POST
- **認証**: ID Token による認証（すべての action で確かめる。ログインなしで呼べる action は無い）
- **CORS 対応**: 適切な CORS ヘッダー設定
- **アクション**: `doPost()` で `action` パラメータにより振り分け
- **スプレッドシート連携**: Google スプレッドシートへの読み書き機能
  - `users` シート: 許可ユーザーリストの管理
  - `rtdbBackups` シート: データバックアップの記録（以前の `backups` シートは、復元のときに読むだけ）

#### 主要アクション

- `ensureAdmin`: 管理者権限の確認
- `lockDisplaySchedule`: ディスプレイの日程ロック
- `logAction`: 操作ログの記録
- `backupRealtimeDatabase`, `restoreRealtimeDatabase`: データバックアップ・復元（復元は `SUPER_ADMIN_EMAILS` の人だけ）

## 7. エラーハンドリング

### 7.1 クライアント側エラーハンドリング

- ネットワークエラー: リトライロジック
- 認証エラー: ログイン画面へのリダイレクト
- バリデーションエラー: ユーザーフレンドリーなメッセージ表示

### 7.2 サーバー側エラーハンドリング

- GAS 側: JSON 形式のエラーレスポンス
- Firebase Rules: 適切なエラーメッセージ

## 8. セキュリティ設計

### 8.1 認証・認可

- Firebase Authentication による厳格な認証
- Firebase Security Rules によるデータアクセス制御
- トークンベースの一時アクセス制御

### 8.2 データ保護

- 機密情報（メールアドレス、電話番号）の適切な管理
- トークンの有効期限管理
- トークンの取り消し機能

### 8.3 XSS 対策

- ユーザー入力の適切なエスケープ
- HTML サニタイゼーション

## 9. パフォーマンス最適化

### 9.1 データ取得最適化

- 必要なデータのみを取得（パス指定）
- インデックスの適切な設定（`.indexOn`）

### 9.2 表示最適化

- FLIP アニメーションによる効率的な DOM 操作
- フォントのプリロード
- 低負荷モード（`?lowgpu=1`）の提供

### 9.3 ネットワーク最適化

- 不要なデータ監視の解除
- ハートビート間隔の最適化（20 秒）

## 10. ログ・監視

### 10.1 ログ機能

- オペレーター操作の記録（`logs/history`）
- エラーログの記録

### 10.2 監視

- ディスプレイセッションの監視（`displayPresence`）
- オペレーターセッションの監視（`operatorPresence`）
- オペレーターチャットの既読状態の監視（`operatorChat/reads`）

## 11. その他の機能設計

### 11.1 印刷機能

- **印刷プレビュー**: DOM/CSS ベースの印刷プレビュー表示
- **印刷設定**: 用紙サイズ、向き、余白の設定
- **印刷データ生成**: スタッフリストの HTML 生成（GL リストの画面から印刷する）
- **印刷実行**: ブラウザの印刷機能を使用

### 11.2 バックアップ・復元

- **バックアップ**: Firebase Realtime Database 全体の JSON 形式でのバックアップ
- **復元**: バックアップデータからの復元処理
- **実行場所**: Google Apps Script から実行

### 11.3 Google スプレッドシート連携

- **users シート**: 許可ユーザーリスト（管理者権限の確認に使用）
- **rtdbBackups シート**: Firebase Realtime Database のバックアップ（セルの上限があるので、1回分を複数の行に分けて入れる）
